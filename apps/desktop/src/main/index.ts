import { app, globalShortcut } from 'electron'
import { registerIpcHandlers } from './ipc'
import { abortAllAgentRuns } from './services/agentService'
import { applyDataDirSync, migrateDataDirIfNeeded } from './services/dataDirService'
import { reloadMcpServers, stopMcpServers } from './services/mcpService'
import { killAllShells } from './services/shellService'
import { initUpdater } from './services/updateService'
import { registerPreviewProtocol, registerPreviewScheme } from './services/previewProtocol'
import { applyQuickShortcut, getQuickSettings, releaseQuickShortcut } from './services/quickService'
import { closeDatabase, getDatabase } from './storage/database'
import { createMainWindow, getMainWindow } from './window'

// 自定义协议的声明必须发生在 app ready 之前
registerPreviewScheme()

// 单实例锁：重复启动时聚焦已有窗口，避免多开
// 数据目录要在任何数据访问之前定下来：用户可能把它改到了别处。
// 这一步必须同步做完，而且要早于单实例锁——锁文件就放在 userData 下。
applyDataDirSync()

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const existingWindow = getMainWindow()
    if (!existingWindow) return
    if (existingWindow.isMinimized()) existingWindow.restore()
    existingWindow.focus()
  })

  app.whenReady().then(async () => {
    // 切换过数据目录时把现有数据复制过去，必须赶在打开数据库之前
    await migrateDataDirIfNeeded()

    // 内容安全策略由渲染页面 head 里的 meta 标签下发（见 electron.vite.config.ts）。
    // 打包后渲染进程走 file://，webRequest.onHeadersReceived 拦不到这类请求。
    getDatabase()
    registerIpcHandlers()
    // 页面与 PDF 预览走自己的协议，由它单独下发策略
    registerPreviewProtocol()
    createMainWindow()
    applyQuickShortcut(getQuickSettings())

    // MCP 服务器是本机进程，启动失败也只记在设置页里，不影响主流程
    void reloadMcpServers().catch(() => undefined)

    // 更新只在后台查一次，用户不点就不下载
    void initUpdater()

    app.on('activate', () => {
      if (!getMainWindow()) createMainWindow()
    })
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    releaseQuickShortcut()
    abortAllAgentRuns()
    // 常驻进程要连子进程一起收掉，不然退出后会留孤儿
    killAllShells()
    // MCP 服务器是本机进程，同样要收掉
    stopMcpServers()
    closeDatabase()
  })

  app.on('window-all-closed', () => {
    // macOS 习惯上保留进程，其余平台直接退出
    if (process.platform !== 'darwin') app.quit()
  })
}

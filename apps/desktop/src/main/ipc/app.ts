import { app, clipboard, ipcMain, shell } from 'electron'
import { IpcChannels } from '@mini-coding/shared'
import { handle } from './handle'

/** 注册关于页与剪贴板相关的 IPC 处理器 */
export function registerAppIpc(): void {
  // 复制走主进程的剪贴板，不依赖渲染进程的权限与安全上下文
  ipcMain.on(IpcChannels.clipboardWrite, (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })

  handle(IpcChannels.appInfo, () => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron ?? '—',
    chrome: process.versions.chrome ?? '—',
    node: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    userDataPath: app.getPath('userData')
  }))

  handle(IpcChannels.appRevealData, () => {
    void shell.openPath(app.getPath('userData'))
  })
}

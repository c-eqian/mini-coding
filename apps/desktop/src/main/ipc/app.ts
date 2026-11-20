import { app, clipboard, dialog, ipcMain, shell } from 'electron'
import { dataDirChooseInputSchema, IpcChannels } from '@mini-coding/shared'
import { chooseDataDir, getDataDirState, resetDataDir } from '../services/dataDirService'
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

  handle(IpcChannels.dataDirGet, () => getDataDirState())

  // 不给目录时弹出系统选择框；给了就直接用（便于脚本与自测）
  handle(IpcChannels.dataDirChoose, async (request) => {
    const input = dataDirChooseInputSchema.parse(request)

    if (input.directory?.trim()) {
      return chooseDataDir(input.directory, input.copyExisting)
    }

    const picked = await dialog.showOpenDialog({
      title: '选择数据保存目录',
      properties: ['openDirectory', 'createDirectory']
    })

    if (picked.canceled || picked.filePaths.length === 0) return getDataDirState()
    return chooseDataDir(picked.filePaths[0], input.copyExisting)
  })

  handle(IpcChannels.dataDirReset, () => resetDataDir())
}

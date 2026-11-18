import { BrowserWindow, ipcMain } from 'electron'
import { IpcChannels } from '@mini-coding/shared'
import { handle } from './handle'

/** 注册窗口控制相关的 IPC 处理器：最小化 / 最大化 / 关闭 / 查询状态 */
export function registerWindowIpc(): void {
  ipcMain.on(IpcChannels.windowMinimize, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.on(IpcChannels.windowToggleMaximize, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
  })

  ipcMain.on(IpcChannels.windowClose, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  handle(IpcChannels.windowIsMaximized, (_request, event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })
}

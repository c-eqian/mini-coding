import { IpcChannels } from '@mini-coding/shared'
import {
  attachUpdateTarget,
  checkForUpdates,
  downloadUpdate,
  getUpdateState,
  quitAndInstall
} from '../services/updateService'
import { handle } from './handle'

/** 注册更新相关的 IPC 处理器 */
export function registerUpdateIpc(): void {
  // 渲染进程挂上来时记下它，之后状态变化直接推过去
  handle(IpcChannels.updateGet, (_request, event) => attachUpdateTarget(event.sender))

  // 用户主动点的检查：结果要如实回给界面，包括失败原因
  handle(IpcChannels.updateCheck, () => checkForUpdates({ silent: false }))

  handle(IpcChannels.updateDownload, () => downloadUpdate())

  handle(IpcChannels.updateInstall, () => {
    quitAndInstall()
    return getUpdateState()
  })
}

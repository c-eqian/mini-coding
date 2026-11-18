import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcInvokeChannel, IpcRequest, IpcResponse } from '@mini-coding/shared'

/**
 * 注册类型化的 invoke 处理器。
 * 入参与返回值均取自共享契约，保证主进程与渲染进程两侧始终一致。
 */
export function handle<C extends IpcInvokeChannel>(
  channel: C,
  handler: (
    request: IpcRequest<C>,
    event: IpcMainInvokeEvent
  ) => IpcResponse<C> | Promise<IpcResponse<C>>
): void {
  ipcMain.handle(channel, (event, request) => handler(request as IpcRequest<C>, event))
}

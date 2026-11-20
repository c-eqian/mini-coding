import {
  agentAbortInputSchema,
  agentRunInputSchema,
  editPreviewSettingSchema,
  IpcChannels,
  permissionRespondInputSchema
} from '@mini-coding/shared'
import { abortAgentRun, startAgentRun } from '../services/agentService'
import {
  getEditPreviewSetting,
  saveEditPreviewSetting
} from '../services/editPreviewService'
import { resolvePermission } from '../services/permissionService'
import { handle } from './handle'

/** 注册 Agent 相关的 IPC 处理器 */
export function registerAgentIpc(): void {
  handle(IpcChannels.agentRun, (request, event) => {
    const input = agentRunInputSchema.parse(request)
    const sender = event.sender

    // 事件只推给发起请求的那个窗口
    const runId = startAgentRun(input, {
      onStream: (streamEvent) => {
        if (sender.isDestroyed()) return
        sender.send(IpcChannels.agentEvent, streamEvent)
      },
      onPermission: (permissionRequest) => {
        if (sender.isDestroyed()) return
        sender.send(IpcChannels.permissionRequest, permissionRequest)
      }
    })

    return { runId }
  })

  handle(IpcChannels.agentAbort, (request) => {
    abortAgentRun(agentAbortInputSchema.parse(request).runId)
  })

  handle(IpcChannels.permissionRespond, async (request) => {
    const input = permissionRespondInputSchema.parse(request)
    // 部分接受时这里会把改动写盘，所以要等它完成再回给渲染进程
    await resolvePermission(input)
  })

  handle(IpcChannels.editPreviewGet, () => getEditPreviewSetting())

  handle(IpcChannels.editPreviewSave, (request) => saveEditPreviewSetting(editPreviewSettingSchema.parse(request)))
}

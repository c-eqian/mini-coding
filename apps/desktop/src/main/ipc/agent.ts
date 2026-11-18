import {
  agentAbortInputSchema,
  agentRunInputSchema,
  IpcChannels,
  permissionRespondInputSchema
} from '@mini-coding/shared'
import { abortAgentRun, startAgentRun } from '../services/agentService'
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

  handle(IpcChannels.permissionRespond, (request) => {
    const input = permissionRespondInputSchema.parse(request)
    resolvePermission(input.requestId, input.decision)
  })
}

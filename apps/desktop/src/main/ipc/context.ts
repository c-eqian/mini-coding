import { contextUsageInputSchema, IpcChannels } from '@mini-coding/shared'
import { getContextUsage } from '../services/contextService'
import { handle } from './handle'

/** 注册上下文用量相关的 IPC 处理器 */
export function registerContextIpc(): void {
  handle(IpcChannels.contextUsage, (request) => {
    const payload = contextUsageInputSchema.parse(request)
    return getContextUsage(payload.sessionId, payload.skillIds)
  })
}

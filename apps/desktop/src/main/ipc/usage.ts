import { IpcChannels, usageExportInputSchema } from '@mini-coding/shared'
import { exportConversation, getUsageSummary } from '../services/usageService'
import { handle } from './handle'

/** 注册用量统计与导出相关的 IPC 处理器 */
export function registerUsageIpc(): void {
  handle(IpcChannels.usageSummary, () => getUsageSummary())

  handle(IpcChannels.usageExport, (request) =>
    exportConversation(usageExportInputSchema.parse(request))
  )
}

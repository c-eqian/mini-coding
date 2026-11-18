import {
  compactionRunInputSchema,
  compactionSettingsSchema,
  compactionStateInputSchema,
  IpcChannels
} from '@mini-coding/shared'
import { compactNow, getCompactionState, saveCompactionSettings } from '../services/contextService'
import { handle } from './handle'

/** 注册上下文压缩相关的 IPC 处理器 */
export function registerCompactionIpc(): void {
  handle(IpcChannels.compactionGet, (request) =>
    getCompactionState(compactionStateInputSchema.parse(request).sessionId)
  )

  handle(IpcChannels.compactionSave, (request) =>
    saveCompactionSettings(compactionSettingsSchema.parse(request))
  )

  handle(IpcChannels.compactionRun, (request) =>
    compactNow(compactionRunInputSchema.parse(request).sessionId)
  )
}

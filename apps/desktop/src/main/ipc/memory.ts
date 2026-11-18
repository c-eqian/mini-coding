import {
  IpcChannels,
  memoryEnabledInputSchema,
  memoryInputSchema,
  memorySaveInputSchema
} from '@mini-coding/shared'
import {
  readMemory,
  revealMemory,
  saveMemory,
  setMemoryEnabled
} from '../services/memoryService'
import { handle } from './handle'

/** 注册记忆相关的 IPC 处理器 */
export function registerMemoryIpc(): void {
  handle(IpcChannels.memoryGet, (request) =>
    readMemory(memoryInputSchema.parse(request).projectPath)
  )

  handle(IpcChannels.memorySave, (request) => {
    const payload = memorySaveInputSchema.parse(request)
    return saveMemory(payload.projectPath, payload.content)
  })

  handle(IpcChannels.memorySetEnabled, (request) => {
    const payload = memoryEnabledInputSchema.parse(request)
    setMemoryEnabled(payload.enabled)
    return readMemory(payload.projectPath ?? null)
  })

  handle(IpcChannels.memoryReveal, (request) => {
    revealMemory(memoryInputSchema.parse(request).projectPath)
  })
}

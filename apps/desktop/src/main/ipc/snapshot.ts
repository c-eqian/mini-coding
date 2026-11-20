import {
  snapshotListInputSchema,
  snapshotRollbackInputSchema,
  IpcChannels
} from '@mini-coding/shared'
import { listCheckpoints, rollbackCheckpoint } from '../services/snapshotService'
import { handle } from './handle'

/** 注册磁盘检查点相关的 IPC 处理器 */
export function registerSnapshotIpc(): void {
  handle(IpcChannels.snapshotList, (request) => {
    const payload = snapshotListInputSchema.parse(request)
    return listCheckpoints(payload.sessionId)
  })

  handle(IpcChannels.snapshotRollback, (request) => {
    const payload = snapshotRollbackInputSchema.parse(request)
    return rollbackCheckpoint(payload.sessionId, payload.turnId)
  })
}

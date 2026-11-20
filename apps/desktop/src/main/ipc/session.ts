import {
  createSessionInputSchema,
  idInputSchema,
  IpcChannels,
  listSessionInputSchema,
  renameSessionInputSchema,
  restoreSessionInputSchema,
  rewindSessionInputSchema,
  setSessionModelInputSchema
} from '@mini-coding/shared'
import {
  createSession,
  listSessions,
  removeSession,
  renameSession,
  setSessionModel
} from '../storage/sessionRepository'
import { clearPermissionGrants } from '../services/permissionService'
import { killShellsForSession } from '../services/shellService'
import { restoreSession, rewindSession } from '../services/rewindService'
import { handle } from './handle'

/** 注册会话相关的 IPC 处理器 */
export function registerSessionIpc(): void {
  handle(IpcChannels.sessionList, (request) => listSessions(listSessionInputSchema.parse(request)))

  handle(IpcChannels.sessionCreate, (request) =>
    createSession(createSessionInputSchema.parse(request))
  )

  handle(IpcChannels.sessionRename, (request) => {
    const payload = renameSessionInputSchema.parse(request)
    return renameSession(payload.id, payload.title)
  })

  handle(IpcChannels.sessionSetModel, (request) =>
    setSessionModel(setSessionModelInputSchema.parse(request))
  )

  handle(IpcChannels.sessionRemove, (request) => {
    const { id } = idInputSchema.parse(request)
    removeSession(id)
    // 会话没了，它的工具授权与常驻进程也一并清掉
    clearPermissionGrants(id)
    killShellsForSession(id)
  })

  handle(IpcChannels.sessionRewind, (request) => {
    const payload = rewindSessionInputSchema.parse(request)
    return rewindSession(payload.sessionId, payload.messageId)
  })

  handle(IpcChannels.sessionRestore, (request) =>
    restoreSession(restoreSessionInputSchema.parse(request).sessionId)
  )
}

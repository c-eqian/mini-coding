import {
  createSessionInputSchema,
  idInputSchema,
  IpcChannels,
  listSessionInputSchema,
  renameSessionInputSchema,
  restoreSessionInputSchema,
  rewindSessionInputSchema,
  setSessionModelInputSchema,
  setSessionPermissionModeInputSchema
} from '@mini-coding/shared'
import {
  createSession,
  listSessions,
  removeSession,
  renameSession,
  setSessionModel,
  setSessionPermissionMode
} from '../storage/sessionRepository'
import {
  clearPermissionGrants,
  clearSessionMode,
  getPermissionSetting,
  setSessionMode
} from '../services/permissionService'
import { killShellsForSession } from '../services/shellService'
import { restoreSession, rewindSession } from '../services/rewindService'
import { removeAttachmentsForSession } from '../services/attachmentService'
import { removePreviewDocsForSession } from '../services/previewDocService'
import { removeSnapshotsForSession } from '../services/snapshotService'
import { handle } from './handle'

/** 注册会话相关的 IPC 处理器 */
export function registerSessionIpc(): void {
  handle(IpcChannels.sessionList, (request) => listSessions(listSessionInputSchema.parse(request)))

  handle(IpcChannels.sessionCreate, (request) => {
    const input = createSessionInputSchema.parse(request)
    // 新会话按通用里的默认权限模式建，之后它自己记着
    return createSession({ ...input, permissionMode: input.permissionMode ?? getPermissionSetting().defaultMode })
  })

  handle(IpcChannels.sessionRename, (request) => {
    const payload = renameSessionInputSchema.parse(request)
    return renameSession(payload.id, payload.title)
  })

  handle(IpcChannels.sessionSetModel, (request) =>
    setSessionModel(setSessionModelInputSchema.parse(request))
  )

  handle(IpcChannels.sessionSetPermissionMode, (request, event) => {
    const payload = setSessionPermissionModeInputSchema.parse(request)
    const released = setSessionMode(payload.id, payload.mode)

    // 新权限直接放行了正在等的确认框，让界面把这些框收掉
    if (!event.sender.isDestroyed()) {
      for (const requestId of released) {
        event.sender.send(IpcChannels.permissionCancelled, { requestId })
      }
    }

    const session = setSessionPermissionMode(payload)
    return session
  })

  handle(IpcChannels.sessionRemove, async (request) => {
    const { id } = idInputSchema.parse(request)
    removeSession(id)
    // 会话没了，它的工具授权、权限模式与常驻进程也一并清掉
    clearPermissionGrants(id)
    clearSessionMode(id)
    killShellsForSession(id)

    // 磁盘上的附件、检查点与预览产物跟着会话一起收掉，否则会永久留在数据目录里。
    // 先删库再删文件：库是真相源，文件删失败最多留垃圾，反过来会出现「会话还在但资料没了」。
    await Promise.all([
      removeAttachmentsForSession(id),
      removeSnapshotsForSession(id),
      removePreviewDocsForSession(id)
    ])
  })

  handle(IpcChannels.sessionRewind, (request) => {
    const payload = rewindSessionInputSchema.parse(request)
    return rewindSession(payload.sessionId, payload.messageId)
  })

  handle(IpcChannels.sessionRestore, (request) =>
    restoreSession(restoreSessionInputSchema.parse(request).sessionId)
  )
}

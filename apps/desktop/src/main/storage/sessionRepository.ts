import { randomUUID } from 'node:crypto'
import type {
  CreateSessionInput,
  ListSessionInput,
  PermissionMode,
  Session,
  SetSessionModelInput,
  SetSessionPermissionModeInput
} from '@mini-coding/shared'
import { getDatabase } from './database'

interface SessionRow {
  id: string
  project_id: string | null
  title: string
  model_config_id: string | null
  model: string | null
  permission_mode: string | null
  created_at: number
  updated_at: number
}

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    modelConfigId: row.model_config_id,
    model: row.model,
    // 老数据没有这一列的值，交给上层按通用里的默认值补
    permissionMode: (row.permission_mode as PermissionMode | null) ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

/**
 * 查询会话列表：projectId 传 undefined 表示不过滤，传 null 表示只要未归档的。
 * 时间戳可能撞在同一毫秒上，因此再用插入顺序 rowid 兜底，保证顺序稳定。
 */
export function listSessions(input: ListSessionInput): Session[] {
  const database = getDatabase()

  if (input.projectId === undefined) {
    const rows = database
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC, rowid DESC')
      .all() as SessionRow[]
    return rows.map(toSession)
  }

  if (input.projectId === null) {
    const rows = database
      .prepare('SELECT * FROM sessions WHERE project_id IS NULL ORDER BY updated_at DESC, rowid DESC')
      .all() as SessionRow[]
    return rows.map(toSession)
  }

  const rows = database
    .prepare('SELECT * FROM sessions WHERE project_id = ? ORDER BY updated_at DESC, rowid DESC')
    .all(input.projectId) as SessionRow[]

  return rows.map(toSession)
}

export function findSession(id: string): Session | null {
  const row = getDatabase().prepare('SELECT * FROM sessions WHERE id = ?').get(id) as
    | SessionRow
    | undefined

  return row ? toSession(row) : null
}

export function createSession(input: CreateSessionInput): Session {
  const now = Date.now()
  const session: Session = {
    id: randomUUID(),
    projectId: input.projectId ?? null,
    title: input.title ?? '新会话',
    modelConfigId: input.modelConfigId ?? null,
    model: input.model ?? null,
    // 建成什么样就定下来，之后再改通用里的默认值不影响已有会话
    permissionMode: input.permissionMode ?? null,
    createdAt: now,
    updatedAt: now
  }

  getDatabase()
    .prepare(
      `INSERT INTO sessions
         (id, project_id, title, model_config_id, model, permission_mode, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      session.id,
      session.projectId,
      session.title,
      session.modelConfigId,
      session.model,
      session.permissionMode ?? null,
      session.createdAt,
      session.updatedAt
    )

  return session
}

/** 切换会话使用的模型，供下次打开时恢复 */
export function setSessionModel(input: SetSessionModelInput): Session {
  getDatabase()
    .prepare('UPDATE sessions SET model_config_id = ?, model = ?, updated_at = ? WHERE id = ?')
    .run(input.modelConfigId, input.model, Date.now(), input.id)

  const session = findSession(input.id)
  if (!session) {
    throw new Error(`会话不存在：${input.id}`)
  }
  return session
}

/** 记住会话的权限模式，供下次打开时恢复 */
export function setSessionPermissionMode(input: SetSessionPermissionModeInput): Session {
  getDatabase()
    .prepare('UPDATE sessions SET permission_mode = ?, updated_at = ? WHERE id = ?')
    .run(input.mode, Date.now(), input.id)

  const session = findSession(input.id)
  if (!session) {
    throw new Error(`会话不存在：${input.id}`)
  }
  return session
}

export function renameSession(id: string, title: string): Session {
  const database = getDatabase()
  database
    .prepare('UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?')
    .run(title, Date.now(), id)

  const session = findSession(id)
  if (!session) {
    throw new Error(`会话不存在：${id}`)
  }
  return session
}

/** 会话有新消息时刷新活跃时间，用于列表排序 */
export function touchSession(id: string): void {
  getDatabase()
    .prepare('UPDATE sessions SET updated_at = ? WHERE id = ?')
    .run(Date.now(), id)
}

/**
 * 回退指针：它之后的消息视为隐藏。
 * 传 null 表示取消回退，全部恢复。
 */
export function setRewindPoint(sessionId: string, messageId: string | null): void {
  getDatabase()
    .prepare('UPDATE sessions SET rewound_at_message_id = ? WHERE id = ?')
    .run(messageId, sessionId)
}

export function getRewindMessageId(sessionId: string): string | null {
  const row = getDatabase()
    .prepare('SELECT rewound_at_message_id FROM sessions WHERE id = ?')
    .get(sessionId) as { rewound_at_message_id: string | null } | undefined

  return row?.rewound_at_message_id ?? null
}

export function clearRewindPoint(sessionId: string): void {
  setRewindPoint(sessionId, null)
}

export function removeSession(id: string): void {
  getDatabase().prepare('DELETE FROM sessions WHERE id = ?').run(id)
}

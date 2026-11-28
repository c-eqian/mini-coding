import { randomUUID } from 'node:crypto'
import {
  appendMessageInputSchema,
  type AppendMessageInput,
  type Message,
  type MessageRole,
  type TokenUsage,
  type ToolCall,
  type ToolStatus
} from '@mini-coding/shared'
import { getDatabase } from './database'
import { clearRewindPoint, getRewindMessageId, touchSession } from './sessionRepository'

interface MessageRow {
  rid: number
  id: string
  session_id: string
  role: MessageRole
  content: string
  reasoning: string | null
  tool_calls: string | null
  tool_call_id: string | null
  tool_status: string | null
  usage: string | null
  plan_mode: number | null
  created_at: number
}

/** 消息在会话里的先后由时间戳与插入顺序共同决定 */
export interface MessagePosition {
  createdAt: number
  rowid: number
}

/** JSON 列在读取时统一做一次解析，空值原样返回 */
function parseJsonColumn<T>(value: string | null): T | null {
  return value === null ? null : (JSON.parse(value) as T)
}

function toMessage(row: MessageRow, hidden: boolean): Message {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    reasoning: row.reasoning,
    toolCalls: parseJsonColumn<ToolCall[]>(row.tool_calls),
    toolCallId: row.tool_call_id,
    toolStatus: row.tool_status as ToolStatus | null,
    usage: parseJsonColumn<TokenUsage>(row.usage),
    planMode: row.plan_mode === 1,
    hidden,
    createdAt: row.created_at
  }
}

function isAfter(row: MessageRow, position: MessagePosition): boolean {
  if (row.created_at !== position.createdAt) return row.created_at > position.createdAt
  return row.rid > position.rowid
}

/** 取某条消息在会话里的位置；不存在时返回 null */
export function findMessagePosition(sessionId: string, messageId: string): MessagePosition | null {
  const row = getDatabase()
    .prepare('SELECT rowid AS rid, created_at FROM messages WHERE id = ? AND session_id = ?')
    .get(messageId, sessionId) as { rid: number; created_at: number } | undefined

  return row ? { createdAt: row.created_at, rowid: row.rid } : null
}

/**
 * 列出会话里的全部消息。
 * 回退之后的消息仍在库里，只是标记为 hidden，界面与模型都跳过它们。
 */
export function listMessages(sessionId: string): Message[] {
  // 同一毫秒写入的消息按插入顺序排列，避免顺序抖动
  const rows = getDatabase()
    .prepare(
      'SELECT rowid AS rid, * FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC'
    )
    .all(sessionId) as MessageRow[]

  const rewindId = getRewindMessageId(sessionId)
  const position = rewindId ? findMessagePosition(sessionId, rewindId) : null

  return rows.map((row) => toMessage(row, position !== null && isAfter(row, position)))
}

/**
 * 回退之后又发来了新消息，说明用户选了另一条路：
 * 被隐藏的那部分直接删掉，指针清空，避免库里越积越多。
 */
function dropRewoundMessages(sessionId: string): void {
  const rewindId = getRewindMessageId(sessionId)
  if (!rewindId) return

  const position = findMessagePosition(sessionId, rewindId)
  if (position) {
    getDatabase()
      .prepare(
        `DELETE FROM messages
          WHERE session_id = ?
            AND (created_at > ? OR (created_at = ? AND rowid > ?))`
      )
      .run(sessionId, position.createdAt, position.createdAt, position.rowid)
  }

  clearRewindPoint(sessionId)
}

/** 追加一条消息，并顺带刷新所属会话的活跃时间 */
export function appendMessage(input: AppendMessageInput): Message {
  const payload = appendMessageInputSchema.parse(input)

  dropRewoundMessages(payload.sessionId)

  const message: Message = {
    id: randomUUID(),
    sessionId: payload.sessionId,
    role: payload.role,
    content: payload.content,
    reasoning: payload.reasoning,
    toolCalls: payload.toolCalls,
    toolCallId: payload.toolCallId,
    toolStatus: payload.toolStatus,
    usage: payload.usage,
    planMode: payload.planMode,
    hidden: false,
    createdAt: Date.now()
  }

  getDatabase()
    .prepare(
      `INSERT INTO messages
         (id, session_id, role, content, reasoning, tool_calls, tool_call_id, tool_status, usage, plan_mode, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      message.id,
      message.sessionId,
      message.role,
      message.content,
      message.reasoning,
      message.toolCalls ? JSON.stringify(message.toolCalls) : null,
      message.toolCallId,
      message.toolStatus,
      message.usage ? JSON.stringify(message.usage) : null,
      message.planMode ? 1 : 0,
      message.createdAt
    )

  touchSession(message.sessionId)
  return message
}

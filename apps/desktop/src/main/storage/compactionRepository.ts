import type { CompactionSettings } from '@mini-coding/shared'
import { getDatabase } from './database'

/** 一条会话只保留一份滚动摘要 */
export interface StoredCompaction {
  sessionId: string
  /** 摘要覆盖到最后一条被压缩的消息 */
  throughMessageId: string
  summary: string
  compressedCount: number
  model: string | null
  createdAt: number
  updatedAt: number
}

interface CompactionRow {
  session_id: string
  through_message_id: string
  summary: string
  compressed_count: number
  model: string | null
  created_at: number
  updated_at: number
}

function toCompaction(row: CompactionRow): StoredCompaction {
  return {
    sessionId: row.session_id,
    throughMessageId: row.through_message_id,
    summary: row.summary,
    compressedCount: row.compressed_count,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function findCompaction(sessionId: string): StoredCompaction | null {
  const row = getDatabase().prepare('SELECT * FROM compactions WHERE session_id = ?').get(sessionId) as
    | CompactionRow
    | undefined

  return row ? toCompaction(row) : null
}

/** 写入摘要：同一条会话只留最新的一份 */
export function saveCompaction(input: {
  sessionId: string
  throughMessageId: string
  summary: string
  compressedCount: number
  model: string | null
}): StoredCompaction {
  const existing = findCompaction(input.sessionId)
  const now = Date.now()

  getDatabase()
    .prepare(
      `INSERT INTO compactions
         (session_id, through_message_id, summary, compressed_count, model, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         through_message_id = excluded.through_message_id,
         summary            = excluded.summary,
         compressed_count   = excluded.compressed_count,
         model              = excluded.model,
         updated_at         = excluded.updated_at`
    )
    .run(
      input.sessionId,
      input.throughMessageId,
      input.summary,
      input.compressedCount,
      input.model,
      existing?.createdAt ?? now,
      now
    )

  const saved = findCompaction(input.sessionId)
  if (!saved) throw new Error('摘要写入失败')
  return saved
}

export function clearCompaction(sessionId: string): void {
  getDatabase().prepare('DELETE FROM compactions WHERE session_id = ?').run(sessionId)
}

/** 会话被删除时一并清掉摘要 */
export function removeCompaction(sessionId: string): void {
  clearCompaction(sessionId)
}

/** 压缩设置的默认值：窗口可用时按窗口的 80% 触发，窗口靠猜时退回 24k */
export function defaultCompactionSettings(): CompactionSettings {
  return {
    enabled: true,
    threshold: 24_000,
    thresholdRatio: 0.8,
    keepRecentTurns: 4,
    summaryModelConfigId: null,
    summaryModel: null,
    verifySummary: false
  }
}

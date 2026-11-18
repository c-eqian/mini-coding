import type { Message } from '@mini-coding/shared'
import { clearCompaction, findCompaction } from '../storage/compactionRepository'
import { findMessagePosition, listMessages } from '../storage/messageRepository'
import { clearRewindPoint, findSession, setRewindPoint } from '../storage/sessionRepository'

/**
 * 摘要是否还成立。
 * 回退点之前的摘要仍然有效；一旦摘要覆盖到回退点之后，它描述的内容已经不在上下文里了，
 * 直接丢掉，下次需要时重新生成。
 */
function keepCompactionIfValid(sessionId: string, targetCreatedAt: number, targetRowid: number): void {
  const compaction = findCompaction(sessionId)
  if (!compaction) return

  const boundary = findMessagePosition(sessionId, compaction.throughMessageId)
  if (!boundary) {
    clearCompaction(sessionId)
    return
  }

  const boundaryIsAfterTarget =
    boundary.createdAt > targetCreatedAt ||
    (boundary.createdAt === targetCreatedAt && boundary.rowid > targetRowid)

  if (boundaryIsAfterTarget) clearCompaction(sessionId)
}

/** 从某条消息处回退：它之后的内容标记为隐藏，记录仍在库里 */
export function rewindSession(sessionId: string, messageId: string): Message[] {
  if (!findSession(sessionId)) throw new Error('会话不存在')

  const target = findMessagePosition(sessionId, messageId)
  if (!target) throw new Error('找不到要回退到的消息')

  setRewindPoint(sessionId, messageId)
  keepCompactionIfValid(sessionId, target.createdAt, target.rowid)

  return listMessages(sessionId)
}

/** 取消回退，重新显示被隐藏的消息 */
export function restoreSession(sessionId: string): Message[] {
  if (!findSession(sessionId)) throw new Error('会话不存在')

  clearRewindPoint(sessionId)
  return listMessages(sessionId)
}

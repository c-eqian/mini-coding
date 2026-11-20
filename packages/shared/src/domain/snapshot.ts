import { z } from 'zod'

/**
 * 一个回合的磁盘检查点。
 * 与消息回退（改的是上下文）不同，这里管的是磁盘上被改过的文件。
 */
export const snapshotViewSchema = z.object({
  turnId: z.string(),
  /** 这一回合的用户消息 id，界面上按它挂回退入口 */
  messageId: z.string().nullable(),
  createdAt: z.number(),
  /** 留了底的改动文件数 */
  fileCount: z.number(),
  /** 备份占用的字节数 */
  bytes: z.number(),
  /** 回退时间；回退过就不再提供入口 */
  rolledBackAt: z.number().nullable(),
  /** 无法自动还原的步骤（命令执行、超大文件等） */
  opaque: z.array(z.string())
})

export type SnapshotView = z.infer<typeof snapshotViewSchema>

export const snapshotListInputSchema = z.object({
  sessionId: z.string().min(1)
})

export type SnapshotListInput = z.infer<typeof snapshotListInputSchema>

export const snapshotRollbackInputSchema = z.object({
  sessionId: z.string().min(1),
  turnId: z.string().min(1)
})

export type SnapshotRollbackInput = z.infer<typeof snapshotRollbackInputSchema>

export const snapshotRollbackResultSchema = z.object({
  ok: z.boolean(),
  /** 还原了多少个文件 */
  restored: z.number(),
  /** 删掉了多少个这一回合新建的文件 */
  removed: z.number(),
  /** 给用户看的一句话结论；失败时是原因 */
  message: z.string()
})

export type SnapshotRollbackResult = z.infer<typeof snapshotRollbackResultSchema>

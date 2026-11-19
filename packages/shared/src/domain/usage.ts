import { z } from 'zod'

/** 一段时间或一个会话的用量汇总 */
export const usageBucketSchema = z.object({
  /** 日期（YYYY-MM-DD）、会话 id，或「连接 + 模型」的组合键 */
  key: z.string(),
  /** 展示用名称 */
  label: z.string(),
  promptTokens: z.number(),
  completionTokens: z.number(),
  totalTokens: z.number(),
  /** 命中前缀缓存的输入 token，是 promptTokens 的子集 */
  cachedTokens: z.number(),
  /** 写入缓存的 token，按加价计费 */
  cacheWriteTokens: z.number(),
  /** 消息条数（含用户与工具消息） */
  messages: z.number()
})

export type UsageBucket = z.infer<typeof usageBucketSchema>

export const usageTotalsSchema = z.object({
  promptTokens: z.number(),
  completionTokens: z.number(),
  totalTokens: z.number(),
  /** 命中前缀缓存的输入 token，命中率 = cachedTokens / promptTokens */
  cachedTokens: z.number(),
  /** 写入缓存的 token */
  cacheWriteTokens: z.number(),
  messages: z.number(),
  sessions: z.number(),
  /** 统计口径：只有助手消息带 usage */
  measuredTurns: z.number(),
  /** 带了 usage 却读不出来的条数；不为 0 说明统计偏低 */
  unreadableTurns: z.number()
})

export type UsageTotals = z.infer<typeof usageTotalsSchema>

export const usageSummarySchema = z.object({
  totals: usageTotalsSchema,
  /** 近期的按天汇总，最新的在前 */
  byDay: z.array(usageBucketSchema),
  /** 按会话汇总，用量高的在前 */
  bySession: z.array(usageBucketSchema),
  /** 按「连接 + 模型」汇总，用量高的在前 */
  byModel: z.array(usageBucketSchema)
})

export type UsageSummary = z.infer<typeof usageSummarySchema>

export const usageExportFormatSchema = z.enum(['markdown', 'json'])

export type UsageExportFormat = z.infer<typeof usageExportFormatSchema>

/** 导出对话记录；sessionId 为空表示导出全部会话 */
export const usageExportInputSchema = z.object({
  sessionId: z.string().nullable(),
  format: usageExportFormatSchema
})

export type UsageExportInput = z.infer<typeof usageExportInputSchema>

export const usageExportResultSchema = z.object({
  ok: z.boolean(),
  path: z.string().nullable(),
  message: z.string().nullable()
})

export type UsageExportResult = z.infer<typeof usageExportResultSchema>

import { z } from 'zod'

/** 上下文用量的分项，单位是估算 token */
export const contextBreakdownSchema = z.object({
  /** 基础提示词 */
  base: z.number(),
  /** 项目信息块 */
  project: z.number(),
  /** 会话最初的任务定义（压缩后锚定目标） */
  task: z.number(),
  /** 更早对话的压缩摘要 */
  summary: z.number(),
  /** 项目记忆 */
  memory: z.number(),
  /** 本轮技能 */
  skills: z.number(),
  /** 本轮 @ 引用的文件正文 */
  files: z.number(),
  /** 联网工具抓回来的正文，从历史消息里单独分出来 */
  web: z.number(),
  /** 历史消息 */
  history: z.number(),
  /** 工具 schema */
  tools: z.number()
})

export type ContextBreakdown = z.infer<typeof contextBreakdownSchema>

export const contextUsageInputSchema = z.object({
  sessionId: z.string().min(1),
  /** 当前选中的技能；技能正文会进系统提示，不带上估算会偏小 */
  skillIds: z.array(z.string()).optional()
})

export type ContextUsageInput = z.infer<typeof contextUsageInputSchema>

/**
 * 当前会话的上下文占用情况。
 * measured 来自上一次请求 provider 上报的输入量（最准，含工具 schema）；
 * estimated 是本地按字符估算的结果，只在没有测量值兜底时使用。
 */
export const contextUsageSchema = z.object({
  sessionId: z.string(),
  measuredTokens: z.number().nullable(),
  estimatedTokens: z.number(),
  windowTokens: z.number(),
  /** 窗口大小是手填的、按模型名推断的，还是用的默认值 */
  windowSource: z.enum(['config', 'preset', 'default']),
  /** 占用百分比，保留一位小数；窗口未知时为 0 */
  percent: z.number(),
  source: z.enum(['measured', 'estimated']),
  breakdown: contextBreakdownSchema,
  compaction: z.object({
    enabled: z.boolean(),
    thresholdTokens: z.number(),
    /** 窗口可用时按这个比例触发 */
    thresholdRatio: z.number(),
    /** 实际生效的触发线 */
    limitTokens: z.number(),
    compressedCount: z.number(),
    updatedAt: z.number().nullable()
  })
})

export type ContextUsage = z.infer<typeof contextUsageSchema>

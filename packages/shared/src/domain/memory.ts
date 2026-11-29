import { z } from 'zod'

/** 压缩设置：触发线按窗口比例算，保留轮数按消息轮数算 */
export const compactionSettingsSchema = z.object({
  /** 关掉之后只保留「立即压缩」这个手动入口 */
  enabled: z.boolean(),
  /** 估算 token 超过触发线就压缩 */
  threshold: z.number().int().min(1000).max(2_000_000),
  /** 窗口大小可用时，按窗口的这个比例作为触发线 */
  thresholdRatio: z.number().min(0.1).max(0.95).default(0.8),
  /** 最近多少轮原样保留 */
  keepRecentTurns: z.number().int().min(1).max(50),
  /** 总结用的模型连接；为空表示用当前会话的模型 */
  summaryModelConfigId: z.string().nullable(),
  summaryModel: z.string().nullable(),
  /** 摘要生成后再自我校验一遍，是否漏了关键信息；多一次模型调用 */
  verifySummary: z.boolean().default(false)
})

export type CompactionSettings = z.infer<typeof compactionSettingsSchema>

/** 压缩状态：设置 + 当前这条会话压缩到哪一步 */
export const compactionStateSchema = z.object({
  settings: compactionSettingsSchema,
  /** 摘要覆盖到哪条消息为止 */
  throughMessageId: z.string().nullable(),
  summary: z.string().nullable(),
  /** 上一次压缩了多少条消息 */
  compressedCount: z.number(),
  /** 摘要的生成时间 */
  updatedAt: z.number().nullable(),
  /** 当前发给模型的上下文估算 token 数（含系统提示与摘要） */
  estimatedTokens: z.number(),
  /** 实际生效的触发线：窗口可用时是窗口比例，否则是绝对阈值 */
  limitTokens: z.number()
})

export type CompactionState = z.infer<typeof compactionStateSchema>

export const compactionStateInputSchema = z.object({
  /** 没有会话时也能读到设置 */
  sessionId: z.string().min(1).nullable(),
  /** 当前选中的技能；技能正文会进系统提示，不带上估算会偏小 */
  skillIds: z.array(z.string()).optional()
})

export type CompactionStateInput = z.infer<typeof compactionStateInputSchema>

export const compactionRunInputSchema = z.object({
  sessionId: z.string().min(1)
})

export type CompactionRunInput = z.infer<typeof compactionRunInputSchema>

/** 手动压缩的结果；没压缩时 reason 说明原因 */
export const compactionResultSchema = z.object({
  compacted: z.boolean(),
  reason: z.string().nullable(),
  /** 本次压缩覆盖的消息条数 */
  compressedCount: z.number(),
  state: compactionStateSchema
})

export type CompactionResult = z.infer<typeof compactionResultSchema>

/** 记忆：项目根目录下的 .mini-coding/memory.md */
export const memoryViewSchema = z.object({
  /** 当前项目目录；没有项目时为 null */
  projectPath: z.string().nullable(),
  /** 记忆文件路径；没有项目时为 null */
  path: z.string().nullable(),
  /** 总开关，关掉之后不再自动沉淀也不再注入 */
  enabled: z.boolean(),
  /** 文件原文 */
  content: z.string(),
  /** 解析出来的条目 */
  entries: z.array(z.string()),
  /** 读取失败时的说明，例如没有项目 */
  error: z.string().nullable()
})

export type MemoryView = z.infer<typeof memoryViewSchema>

export const memoryInputSchema = z.object({
  projectPath: z.string().min(1)
})

export type MemoryInput = z.infer<typeof memoryInputSchema>

export const memorySaveInputSchema = z.object({
  projectPath: z.string().min(1),
  content: z.string()
})

export type MemorySaveInput = z.infer<typeof memorySaveInputSchema>

export const memoryEnabledInputSchema = z.object({
  enabled: z.boolean(),
  /** 顺带带上项目目录，主进程可以直接返回这个项目的视图 */
  projectPath: z.string().nullable().optional()
})

export type MemoryEnabledInput = z.infer<typeof memoryEnabledInputSchema>

/** 记忆文件的标题行，写入与解析都以它为准 */
export const MEMORY_HEADING = '# 项目记忆'

/** 解析记忆文件里的条目，只认 `- ` 开头的行 */
export function parseMemoryEntries(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim())
    .filter(Boolean)
}

/** 按统一格式渲染记忆文件 */
export function renderMemoryContent(entries: string[]): string {
  if (entries.length === 0) return `${MEMORY_HEADING}\n`

  return `${MEMORY_HEADING}\n\n${entries.map((entry) => `- ${entry}`).join('\n')}\n`
}

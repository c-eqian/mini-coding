import { z } from 'zod'
import { messageSchema, toolCallSchema, toolStatusSchema } from './message'
import { editPreviewSchema } from './diff'

/** 发起一次生成 */
export const agentRunInputSchema = z.object({
  sessionId: z.string().min(1),
  /** 本次输入的内容；重试时省略，改为复用历史里最后一条用户消息 */
  prompt: z.string().min(1).optional(),
  /** 指定本次使用的模型连接；为空则沿用会话上已选的 */
  modelConfigId: z.string().nullable().optional(),
  /** 指定本次使用的具体模型；为空则沿用会话上已选的 */
  model: z.string().nullable().optional(),
  /** 本轮附加到系统提示的技能标识，正文由主进程读取 */
  skillIds: z.array(z.string()).optional()
})

export type AgentRunInput = z.infer<typeof agentRunInputSchema>

/** 空字符串按「没给」处理：草稿在拿到真实 runId 之前就是空串，不该因此报校验错 */
const optionalId = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional()
)

export const agentAbortInputSchema = z
  .object({
    /** 要中止的那一轮 */
    runId: optionalId,
    /** 或者：中止这个会话里所有还在跑的轮次（runId 过期或还没拿到时的退路） */
    sessionId: optionalId
  })
  .refine((value) => Boolean(value.runId || value.sessionId), {
    message: '至少要给出 runId 或 sessionId'
  })

export type AgentAbortInput = z.infer<typeof agentAbortInputSchema>

/** 工具对系统的影响程度，决定是否需要用户确认 */
export const toolRiskSchema = z.enum(['read', 'write', 'execute'])

export type ToolRisk = z.infer<typeof toolRiskSchema>

/** 一次工具调用的执行结果 */
export const toolResultSchema = z.object({
  callId: z.string(),
  name: z.string(),
  status: toolStatusSchema,
  output: z.string(),
  durationMs: z.number()
})

export type ToolResult = z.infer<typeof toolResultSchema>

/** 这次调用可以放开的范围；没有时只能按工具名整体放开 */
export const grantScopeSchema = z.object({
  /** 存放用的键，例如 dir:src */
  key: z.string(),
  /** 按钮上的一句话，例如「写 src/」 */
  label: z.string()
})

export type GrantScope = z.infer<typeof grantScopeSchema>

/** 需要用户确认的工具调用 */
export const permissionRequestSchema = z.object({
  requestId: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  call: toolCallSchema,
  risk: toolRiskSchema,
  /** 给用户看的一句话说明，例如要写入哪个文件 */
  summary: z.string(),
  /** 写操作在执行前给出的 diff 预览；关掉「编辑前预览」或改动过大时为空 */
  preview: editPreviewSchema.nullable().optional(),
  /** 本会话授权的候选范围；为空表示只能按工具名整体放开 */
  grant: grantScopeSchema.nullable().optional()
})

export type PermissionRequest = z.infer<typeof permissionRequestSchema>

export const permissionDecisionSchema = z.enum(['allow', 'allow-session', 'allow-hunks', 'deny'])

export type PermissionDecision = z.infer<typeof permissionDecisionSchema>

export const permissionRespondInputSchema = z.object({
  requestId: z.string().min(1),
  decision: permissionDecisionSchema,
  /** decision 为 allow-hunks 时，用户接受的那几块 */
  acceptedHunks: z.array(z.number().int().nonnegative()).optional(),
  /** decision 为 allow-session 时，放开哪个范围；不给表示按整个工具放开 */
  scopeKey: z.string().optional()
})

export type PermissionRespondInput = z.infer<typeof permissionRespondInputSchema>

/** 模型给出的一个候选方案 */
export const choiceOptionSchema = z.object({
  title: z.string(),
  /** 两三句说明：怎么做、代价是什么 */
  summary: z.string(),
  /** 可选的取舍要点 */
  tradeoffs: z.array(z.string()).optional()
})

export type ChoiceOption = z.infer<typeof choiceOptionSchema>

/** 计划模式下模型请用户在候选方案里点一条 */
export const choiceRequestSchema = z.object({
  requestId: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  question: z.string(),
  /** 调研到的现状与参考做法，供用户判断 */
  research: z.string().nullable().optional(),
  options: z.array(choiceOptionSchema).min(1),
  /** 推荐哪一条（从 0 开始） */
  recommendedIndex: z.number().int().nonnegative().nullable().optional(),
  /** 为什么推荐它，一句话 */
  recommendReason: z.string().nullable().optional()
})

export type ChoiceRequest = z.infer<typeof choiceRequestSchema>

export const choiceRespondInputSchema = z.object({
  requestId: z.string().min(1),
  /** 选中的下标；不给表示用户放弃，让模型自己决定或换个方式 */
  index: z.number().int().nonnegative().nullable()
})

export type ChoiceRespondInput = z.infer<typeof choiceRespondInputSchema>

/**
 * 生成过程中主进程推给渲染进程的事件。
 * 文本与思考过程按增量下发；一轮助手输出结束后用 turn 事件带上已落库的消息。
 */
export type AgentStreamEvent = { runId: string; sessionId: string } & (
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; call: z.infer<typeof toolCallSchema> }
  | { type: 'tool_result'; result: ToolResult }
  | { type: 'turn'; message: z.infer<typeof messageSchema> }
  | { type: 'done' }
  | { type: 'aborted'; message?: z.infer<typeof messageSchema> }
  /** 这一轮跑到工具步数上限就停了，内容照常保留 */
  | { type: 'capped'; message: string }
  /** 发送前自动压缩了历史，告诉用户压缩了多少条 */
  | { type: 'compaction'; compressedCount: number }
  | { type: 'error'; message: string }
)

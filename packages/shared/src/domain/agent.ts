import { z } from 'zod'
import { messageSchema, toolCallSchema, toolStatusSchema } from './message'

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

/** 中断一次生成 */
export const agentAbortInputSchema = z.object({
  runId: z.string().min(1)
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

/** 需要用户确认的工具调用 */
export const permissionRequestSchema = z.object({
  requestId: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  call: toolCallSchema,
  risk: toolRiskSchema,
  /** 给用户看的一句话说明，例如要写入哪个文件 */
  summary: z.string()
})

export type PermissionRequest = z.infer<typeof permissionRequestSchema>

export const permissionDecisionSchema = z.enum(['allow', 'allow-session', 'deny'])

export type PermissionDecision = z.infer<typeof permissionDecisionSchema>

export const permissionRespondInputSchema = z.object({
  requestId: z.string().min(1),
  decision: permissionDecisionSchema
})

export type PermissionRespondInput = z.infer<typeof permissionRespondInputSchema>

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
  | { type: 'error'; message: string }
)

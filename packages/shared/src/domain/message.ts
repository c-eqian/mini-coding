import { z } from 'zod'

export const messageRoleSchema = z.enum(['system', 'user', 'assistant', 'tool'])

export type MessageRole = z.infer<typeof messageRoleSchema>

/** 单次调用的 token 消耗 */
export const tokenUsageSchema = z.object({
  /** 总输入：各家口径不同（Anthropic 的 input_tokens 不含缓存部分），适配器统一补齐 */
  promptTokens: z.number(),
  completionTokens: z.number(),
  totalTokens: z.number(),
  /** 命中前缀缓存的输入 token，是 promptTokens 的子集；供应商不报时为 0 */
  cachedTokens: z.number().default(0),
  /** 本次写入缓存的 token，Anthropic 会报且按加价计费；其他供应商为 0 */
  cacheWriteTokens: z.number().default(0)
})

export type TokenUsage = z.infer<typeof tokenUsageSchema>

/** 模型发起的工具调用 */
export const toolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** 保持模型返回的原始 JSON 字符串，便于原样回传 */
  arguments: z.string()
})

export type ToolCall = z.infer<typeof toolCallSchema>

/** 工具调用的结果状态；只有 tool 角色的消息才有值 */
export const toolStatusSchema = z.enum(['success', 'error', 'denied'])

export type ToolStatus = z.infer<typeof toolStatusSchema>

/** 消息：会话中的一条记录 */
export const messageSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  role: messageRoleSchema,
  content: z.string(),
  /** 思考过程，与正文分开存放以便折叠展示 */
  reasoning: z.string().nullable(),
  /** 助手消息发起的工具调用 */
  toolCalls: z.array(toolCallSchema).nullable(),
  /** 工具消息对应的调用 id */
  toolCallId: z.string().nullable(),
  /** 工具消息的执行结果状态 */
  toolStatus: toolStatusSchema.nullable(),
  /** 该条消息（通常为助手消息）的 token 消耗 */
  usage: tokenUsageSchema.nullable(),
  /** 是否在计划模式下产出；界面据此用小字方案卡渲染 */
  planMode: z.boolean().default(false),
  /**
   * 是否已被回退隐藏。
   * 回退是软删除，记录还在库里，取消回退就能重新看到。
   */
  hidden: z.boolean(),
  createdAt: z.number()
})

export type Message = z.infer<typeof messageSchema>

/** 追加消息的入参，除会话与角色外均可省略 */
export const appendMessageInputSchema = z.object({
  sessionId: z.string(),
  role: messageRoleSchema,
  content: z.string().default(''),
  reasoning: z.string().nullable().default(null),
  toolCalls: z.array(toolCallSchema).nullable().default(null),
  toolCallId: z.string().nullable().default(null),
  toolStatus: toolStatusSchema.nullable().default(null),
  usage: tokenUsageSchema.nullable().default(null),
  planMode: z.boolean().default(false)
})

export type AppendMessageInput = z.input<typeof appendMessageInputSchema>

/** 查询某个会话消息的入参 */
export const listMessageInputSchema = z.object({
  sessionId: z.string().min(1)
})

export type ListMessageInput = z.infer<typeof listMessageInputSchema>

/** 从某条消息回退：它之后的内容先隐藏，之后可以再恢复 */
export const rewindSessionInputSchema = z.object({
  sessionId: z.string().min(1),
  messageId: z.string().min(1)
})

export type RewindSessionInput = z.infer<typeof rewindSessionInputSchema>

/** 取消回退，把隐藏的消息重新放出来 */
export const restoreSessionInputSchema = z.object({
  sessionId: z.string().min(1)
})

export type RestoreSessionInput = z.infer<typeof restoreSessionInputSchema>

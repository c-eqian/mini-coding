import type { ProviderId, TokenUsage, ToolCall } from '@mini-coding/shared'

/** 发给模型的对话消息，各协议适配器负责转换成自己的格式 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  /** 助手消息发起的工具调用 */
  toolCalls?: ToolCall[]
  /** 角色为 tool 时，对应的调用 id */
  toolCallId?: string
  /** 历史里的思考过程，部分模型支持回传 */
  reasoning?: string
}

/** 暴露给模型的工具定义，parameters 为 JSON Schema */
export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ChatRequest {
  model: string
  messages: ChatMessage[]
  tools?: ToolSpec[]
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}

/**
 * 归一化后的流式分片。
 * 各协议的差异（字段名、是否单独返回思考过程、工具调用参数的分片方式）
 * 都在适配器内部消化，上层只处理这几种事件。
 */
export type StreamChunk =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'done'; finishReason: string }

/** 连接一个模型服务所需的配置 */
export interface ProviderConfig {
  providerId: ProviderId
  baseUrl: string
  apiKey: string
}

export interface ProviderCapabilities {
  /** 是否支持工具调用 */
  tools: boolean
  /** 是否有独立的思考过程字段 */
  reasoning: boolean
  /** 是否必须配置密钥 */
  requiresApiKey: boolean
}

export interface Provider {
  readonly id: ProviderId
  readonly capabilities: ProviderCapabilities
  streamChat(request: ChatRequest): AsyncIterable<StreamChunk>
}

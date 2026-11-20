import type { ProviderId, TokenUsage, ToolCall } from '@mini-coding/shared'

/** 可以直接发给模型的图片：base64 数据，不带 data: 前缀 */
export interface ImagePart {
  /** 例如 image/png */
  mediaType: string
  data: string
}

/** 发给模型的对话消息，各协议适配器负责转换成自己的格式 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  /**
   * 图片附件。放在独立字段而不是把 content 改成联合类型：
   * 现有代码里 content 的读取点很多，加一个可选字段等价且改动面小得多。
   * 不支持图片的供应商由宿主在发送前降级成一句说明。
   */
  images?: ImagePart[]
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
  /** 是否能把图片作为输入发给模型 */
  images: boolean
}

export interface Provider {
  readonly id: ProviderId
  readonly capabilities: ProviderCapabilities
  streamChat(request: ChatRequest): AsyncIterable<StreamChunk>
}

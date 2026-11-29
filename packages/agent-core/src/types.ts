import type { ChatMessage, Provider } from '@mini-coding/llm'
import type { TokenUsage, ToolCall, ToolResult } from '@mini-coding/shared'
import type { ToolContext, ToolRegistry } from './tools'

/** 内核产出的过程事件，由宿主翻译成对外的流式事件 */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'tool_result'; result: ToolResult }
  | {
      type: 'assistant_turn'
      content: string
      reasoning: string
      toolCalls: ToolCall[] | null
      usage: TokenUsage | null
    }
  | { type: 'capped'; message: string }
  | { type: 'error'; message: string }

export interface AgentRunOptions {
  provider: Provider
  model: string
  messages: ChatMessage[]
  signal: AbortSignal
  /** 工具注册表；不传则退化为单轮对话 */
  tools?: ToolRegistry
  /** 工具执行上下文，含工作目录与权限回调 */
  toolContext?: ToolContext
  temperature?: number
  maxTokens?: number
  /** 一次运行里最多几轮模型调用 */
  maxSteps?: number
  /**
   * 每轮回填完工具结果后调用，用来做运行中的预算检查。
   * 返回说明文字表示应当停下（内容照常保留），返回 null 表示继续。
   */
  shouldStop?: (messages: ChatMessage[]) => string | null
}

import type { ChatMessage, Provider, ProviderConfig } from '../types'
import { ensureResponseOk, iterateSse } from '../stream'
import { joinUrl } from '../url'

const DEFAULT_MAX_TOKENS = 4096
const ANTHROPIC_VERSION = '2023-06-01'

/** 显式前缀缓存断点；OpenAI / DeepSeek / Gemini 是服务端自动做的，不需要标 */
const CACHE_CONTROL = { type: 'ephemeral' }

interface AnthropicContentBlock {
  type: string
  text?: string
  id?: string
  name?: string
  input?: unknown
  tool_use_id?: string
  content?: unknown
  cache_control?: { type: string }
  /** type 为 image 时的图片来源 */
  source?: { type: 'base64'; media_type: string; data: string }
}

interface AnthropicMessage {
  role: 'user' | 'assistant'
  content: AnthropicContentBlock[]
}

interface AnthropicUsage {
  input_tokens?: number
  output_tokens?: number
  /** 命中缓存、按折扣计费的输入 token */
  cache_read_input_tokens?: number
  /** 写入缓存、按加价计费的输入 token */
  cache_creation_input_tokens?: number
}

interface AnthropicStreamEvent {
  type?: string
  index?: number
  content_block?: AnthropicContentBlock
  delta?: {
    type?: string
    text?: string
    thinking?: string
    partial_json?: string
    stop_reason?: string | null
  }
  message?: { usage?: AnthropicUsage }
  usage?: AnthropicUsage
  error?: { type?: string; message?: string }
}

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

/** 转换成 Anthropic 的 system + messages 结构，连续的 tool 结果会合并进同一条 user 消息 */
function toAnthropicMessages(messages: ChatMessage[]): {
  system?: string
  messages: AnthropicMessage[]
} {
  const systemParts: string[] = []
  const converted: AnthropicMessage[] = []

  for (const message of messages) {
    if (message.role === 'system') {
      systemParts.push(message.content)
      continue
    }

    if (message.role === 'tool') {
      const block: AnthropicContentBlock = {
        type: 'tool_result',
        tool_use_id: message.toolCallId ?? '',
        content: message.content
      }
      const previous = converted[converted.length - 1]
      const isToolResultGroup =
        previous?.role === 'user' && previous.content.every((item) => item.type === 'tool_result')

      if (isToolResultGroup) {
        previous.content.push(block)
      } else {
        converted.push({ role: 'user', content: [block] })
      }
      continue
    }

    if (message.role === 'assistant') {
      const blocks: AnthropicContentBlock[] = []
      if (message.content) blocks.push({ type: 'text', text: message.content })
      for (const call of message.toolCalls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: call.id,
          name: call.name,
          input: parseArguments(call.arguments)
        })
      }
      converted.push({
        role: 'assistant',
        content: blocks.length > 0 ? blocks : [{ type: 'text', text: '' }]
      })
      continue
    }

    const userBlocks: AnthropicContentBlock[] = [{ type: 'text', text: message.content }]
    for (const image of message.images ?? []) {
      userBlocks.push({
        type: 'image',
        source: { type: 'base64', media_type: image.mediaType, data: image.data }
      })
    }

    converted.push({ role: 'user', content: userBlocks })
  }

  return {
    system: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    messages: converted
  }
}

/**
 * 在最后一条消息的末尾块打断点，下一轮就能复用「工具 + 系统 + 已有对话」这段前缀。
 * 前缀必须逐字节相同才会命中，所以系统提示的构造要保持确定性。
 */
function markCacheBreakpoint(messages: AnthropicMessage[]): void {
  const last = messages[messages.length - 1]
  const block = last?.content[last.content.length - 1]
  if (block) block.cache_control = CACHE_CONTROL
}

/** Anthropic Messages API 适配器 */
export function createAnthropicProvider(config: ProviderConfig): Provider {
  return {
    id: 'anthropic',
    capabilities: { tools: true, reasoning: true, requiresApiKey: true, images: true },

    async *streamChat(request) {
      const { system, messages } = toAnthropicMessages(request.messages)
      markCacheBreakpoint(messages)

      const body: Record<string, unknown> = {
        model: request.model,
        max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
        messages,
        stream: true
      }
      // 前缀顺序是「工具 → 系统 → 消息」，标在系统末尾即可连带缓存工具 schema
      if (system) body.system = [{ type: 'text', text: system, cache_control: CACHE_CONTROL }]
      if (request.temperature !== undefined) body.temperature = request.temperature
      if (request.tools?.length) {
        body.tools = request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.parameters
        }))
      }

      const response = await fetch(joinUrl(config.baseUrl, '/v1/messages'), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'anthropic-version': ANTHROPIC_VERSION,
          'x-api-key': config.apiKey
        },
        body: JSON.stringify(body),
        signal: request.signal
      })
      await ensureResponseOk(response, 'Anthropic')

      // 工具调用的参数同样是分片下发，按 content block 的 index 累积
      const pendingCalls = new Map<number, { id: string; name: string; args: string }>()
      let promptTokens = 0
      let cachedTokens = 0
      let cacheWriteTokens = 0
      let completionTokens = 0
      let finishReason = 'stop'

      for await (const event of iterateSse(response)) {
        const payload = JSON.parse(event.data) as AnthropicStreamEvent

        if (payload.type === 'error') {
          throw new Error(`Anthropic 返回错误：${payload.error?.message ?? '未知错误'}`)
        }

        if (payload.type === 'message_start') {
          const usage = payload.message?.usage
          cachedTokens = usage?.cache_read_input_tokens ?? 0
          cacheWriteTokens = usage?.cache_creation_input_tokens ?? 0
          // Anthropic 的 input_tokens 不含缓存读写，补齐成「总输入」才能和别的供应商比
          promptTokens = (usage?.input_tokens ?? 0) + cachedTokens + cacheWriteTokens
          continue
        }

        if (payload.type === 'content_block_start') {
          const block = payload.content_block
          if (block?.type === 'tool_use') {
            pendingCalls.set(payload.index ?? 0, {
              id: block.id ?? '',
              name: block.name ?? '',
              args: ''
            })
          }
          continue
        }

        if (payload.type === 'content_block_delta') {
          const delta = payload.delta
          if (delta?.type === 'text_delta' && delta.text) {
            yield { type: 'text', delta: delta.text }
          } else if (delta?.type === 'thinking_delta' && delta.thinking) {
            yield { type: 'reasoning', delta: delta.thinking }
          } else if (delta?.type === 'input_json_delta' && delta.partial_json !== undefined) {
            const pending = pendingCalls.get(payload.index ?? 0)
            if (pending) pending.args += delta.partial_json
          }
          continue
        }

        if (payload.type === 'message_delta') {
          if (payload.delta?.stop_reason) finishReason = payload.delta.stop_reason
          completionTokens = payload.usage?.output_tokens ?? completionTokens
        }
      }

      for (const call of pendingCalls.values()) {
        if (!call.name) continue
        yield {
          type: 'tool_call',
          call: { id: call.id || `call_${call.name}`, name: call.name, arguments: call.args || '{}' }
        }
      }

      yield {
        type: 'usage',
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          cachedTokens,
          cacheWriteTokens
        }
      }
      yield { type: 'done', finishReason }
    }
  }
}

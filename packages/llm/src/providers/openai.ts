import type { Provider, ProviderConfig, ChatMessage } from '../types'
import { ensureResponseOk, iterateSse } from '../stream'
import { joinUrl } from '../url'

interface OpenAiToolCallDelta {
  index?: number
  id?: string
  function?: { name?: string; arguments?: string }
}

interface OpenAiChunk {
  choices?: Array<{
    delta?: {
      content?: string | null
      /** DeepSeek、Qwen、Kimi 等兼容实现的思考过程字段 */
      reasoning_content?: string | null
      reasoning?: string | null
      tool_calls?: OpenAiToolCallDelta[]
    }
    finish_reason?: string | null
  }>
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    /** OpenAI 及多数兼容网关把缓存命中数放在这里 */
    prompt_tokens_details?: { cached_tokens?: number } | null
    /** DeepSeek 的独立字段写法 */
    prompt_cache_hit_tokens?: number
  } | null
}

function toOpenAiMessages(messages: ChatMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: message.toolCallId ?? '',
        content: message.content
      }
    }

    if (message.role === 'assistant' && message.toolCalls?.length) {
      return {
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: call.arguments }
        }))
      }
    }

    if (message.images?.length) {
      return {
        role: message.role,
        content: [
          { type: 'text', text: message.content },
          ...message.images.map((image) => ({
            type: 'image_url',
            image_url: { url: `data:${image.mediaType};base64,${image.data}` }
          }))
        ]
      }
    }

    return { role: message.role, content: message.content }
  })
}

/** OpenAI 兼容协议的适配器，覆盖 OpenAI 及多数国产兼容网关 */
export function createOpenAiProvider(config: ProviderConfig): Provider {
  return {
    id: 'openai',
    capabilities: { tools: true, reasoning: true, requiresApiKey: true, images: true },

    async *streamChat(request) {
      const body: Record<string, unknown> = {
        model: request.model,
        messages: toOpenAiMessages(request.messages),
        stream: true,
        // 让服务端在最后一个分片里带回用量
        stream_options: { include_usage: true }
      }

      if (request.temperature !== undefined) body.temperature = request.temperature
      if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens
      if (request.tools?.length) {
        body.tools = request.tools.map((tool) => ({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters
          }
        }))
      }

      const response = await fetch(joinUrl(config.baseUrl, '/chat/completions'), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {})
        },
        body: JSON.stringify(body),
        signal: request.signal
      })
      await ensureResponseOk(response, 'OpenAI')

      // 工具调用的参数是按分片下发的，先按 index 累积，等流结束时整条产出
      const pendingCalls = new Map<number, { id: string; name: string; args: string }>()
      let finishReason = 'stop'

      for await (const event of iterateSse(response)) {
        if (event.data === '[DONE]') break

        const chunk = JSON.parse(event.data) as OpenAiChunk
        const choice = chunk.choices?.[0]

        if (choice?.delta?.reasoning_content) {
          yield { type: 'reasoning', delta: choice.delta.reasoning_content }
        } else if (choice?.delta?.reasoning) {
          yield { type: 'reasoning', delta: choice.delta.reasoning }
        }

        if (choice?.delta?.content) {
          yield { type: 'text', delta: choice.delta.content }
        }

        for (const delta of choice?.delta?.tool_calls ?? []) {
          const index = delta.index ?? 0
          const pending = pendingCalls.get(index) ?? { id: '', name: '', args: '' }
          if (delta.id) pending.id = delta.id
          if (delta.function?.name) pending.name = delta.function.name
          if (delta.function?.arguments) pending.args += delta.function.arguments
          pendingCalls.set(index, pending)
        }

        if (choice?.finish_reason) finishReason = choice.finish_reason

        if (chunk.usage) {
          yield {
            type: 'usage',
            usage: {
              promptTokens: chunk.usage.prompt_tokens ?? 0,
              completionTokens: chunk.usage.completion_tokens ?? 0,
              totalTokens: chunk.usage.total_tokens ?? 0,
              // 前缀缓存是服务端自动生效的，能拿到的只有这个命中数
              cachedTokens:
                chunk.usage.prompt_tokens_details?.cached_tokens ??
                chunk.usage.prompt_cache_hit_tokens ??
                0,
              cacheWriteTokens: 0
            }
          }
        }
      }

      for (const call of pendingCalls.values()) {
        if (!call.name) continue
        yield {
          type: 'tool_call',
          call: { id: call.id || `call_${call.name}`, name: call.name, arguments: call.args || '{}' }
        }
      }

      yield { type: 'done', finishReason }
    }
  }
}

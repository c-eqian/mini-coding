import type { ChatMessage, Provider, ProviderConfig } from '../types'
import { ensureResponseOk, iterateJsonLines } from '../stream'
import { joinUrl } from '../url'

interface OllamaStreamPayload {
  message?: {
    role?: string
    content?: string
    thinking?: string
    tool_calls?: Array<{ function?: { name?: string; arguments?: unknown } }>
  }
  done?: boolean
  done_reason?: string
  prompt_eval_count?: number
  eval_count?: number
  error?: string
}

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function toOllamaMessages(messages: ChatMessage[]): unknown[] {
  // Ollama 按工具名把结果配回对应的调用，所以先收一份 id -> 名字的表
  const toolNames = new Map<string, string>()
  for (const message of messages) {
    for (const call of message.toolCalls ?? []) toolNames.set(call.id, call.name)
  }

  return messages.map((message) => {
    if (message.role === 'tool') {
      const name = message.toolCallId ? toolNames.get(message.toolCallId) : undefined
      return {
        role: 'tool',
        content: message.content,
        ...(name ? { tool_name: name } : {})
      }
    }

    if (message.role === 'assistant' && message.toolCalls?.length) {
      return {
        role: 'assistant',
        content: message.content,
        // Ollama 的工具参数要求是对象而不是字符串
        tool_calls: message.toolCalls.map((call) => ({
          function: { name: call.name, arguments: parseArguments(call.arguments) }
        }))
      }
    }

    return { role: message.role, content: message.content }
  })
}

/** Ollama 本地服务适配器 */
export function createOllamaProvider(config: ProviderConfig): Provider {
  return {
    id: 'ollama',
    // 本地模型是否吃图片取决于具体模型，统一按不支持处理，由宿主降级成路径说明
    capabilities: { tools: true, reasoning: true, requiresApiKey: false, images: false },

    async *streamChat(request) {
      const body: Record<string, unknown> = {
        model: request.model,
        messages: toOllamaMessages(request.messages),
        stream: true
      }

      const options: Record<string, unknown> = {}
      if (request.temperature !== undefined) options.temperature = request.temperature
      if (request.maxTokens !== undefined) options.num_predict = request.maxTokens
      if (Object.keys(options).length > 0) body.options = options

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

      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`

      const response = await fetch(joinUrl(config.baseUrl, '/api/chat'), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: request.signal
      })
      await ensureResponseOk(response, 'Ollama')

      let callSequence = 0

      for await (const line of iterateJsonLines(response)) {
        const payload = line as OllamaStreamPayload

        if (payload.error) {
          throw new Error(`Ollama 返回错误：${payload.error}`)
        }

        if (payload.message?.thinking) {
          yield { type: 'reasoning', delta: payload.message.thinking }
        }

        if (payload.message?.content) {
          yield { type: 'text', delta: payload.message.content }
        }

        for (const call of payload.message?.tool_calls ?? []) {
          if (!call.function?.name) continue
          callSequence += 1
          yield {
            type: 'tool_call',
            call: {
              id: `call_${request.model}_${callSequence}`,
              name: call.function.name,
              arguments: JSON.stringify(call.function.arguments ?? {})
            }
          }
        }

        if (payload.done) {
          // Ollama 的用量字段在最后一个分片里给出
          yield {
            type: 'usage',
            usage: {
              promptTokens: payload.prompt_eval_count ?? 0,
              completionTokens: payload.eval_count ?? 0,
              totalTokens: (payload.prompt_eval_count ?? 0) + (payload.eval_count ?? 0),
              // 本地推理不按 token 计费；这里的计数是否已排除 KV 复用的部分，文档没写清，按原样上报
              cachedTokens: 0,
              cacheWriteTokens: 0
            }
          }
          yield { type: 'done', finishReason: payload.done_reason ?? 'stop' }
          return
        }
      }
    }
  }
}

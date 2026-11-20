import type { ChatMessage, Provider, ProviderConfig } from '../types'
import { ensureResponseOk, iterateSse } from '../stream'
import { joinUrl } from '../url'

interface GeminiPart {
  text?: string
  functionCall?: { name?: string; args?: unknown }
}

interface GeminiStreamPayload {
  candidates?: Array<{
    content?: { role?: string; parts?: GeminiPart[] }
    finishReason?: string
  }>
  usageMetadata?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
    totalTokenCount?: number
    /** 隐式缓存的命中数，是 promptTokenCount 的子集 */
    cachedContentTokenCount?: number
  }
}

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

/**
 * 转换成 Gemini 的 contents 结构。
 * Gemini 的工具结果需要回传函数名，而调用 id 由我们自己生成，
 * 因此这里边转换边建立 id -> name 的映射。
 */
function toGeminiContents(messages: ChatMessage[]): { system?: string; contents: unknown[] } {
  const systemParts: string[] = []
  const contents: Array<{ role: 'user' | 'model'; parts: unknown[] }> = []
  const toolNames = new Map<string, string>()

  for (const message of messages) {
    if (message.role === 'system') {
      systemParts.push(message.content)
      continue
    }

    if (message.role === 'tool') {
      const name = toolNames.get(message.toolCallId ?? '') ?? 'tool'
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name, response: { content: message.content } } }]
      })
      continue
    }

    if (message.role === 'assistant') {
      const parts: unknown[] = []
      if (message.content) parts.push({ text: message.content })
      for (const call of message.toolCalls ?? []) {
        toolNames.set(call.id, call.name)
        parts.push({ functionCall: { name: call.name, args: parseArguments(call.arguments) } })
      }
      contents.push({ role: 'model', parts: parts.length > 0 ? parts : [{ text: '' }] })
      continue
    }

    const userParts: unknown[] = [{ text: message.content }]
    for (const image of message.images ?? []) {
      userParts.push({ inlineData: { mimeType: image.mediaType, data: image.data } })
    }

    contents.push({ role: 'user', parts: userParts })
  }

  return {
    system: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    contents
  }
}

/** Google Gemini 适配器 */
export function createGeminiProvider(config: ProviderConfig): Provider {
  return {
    id: 'gemini',
    // Gemini 不返回独立的思考过程字段
    capabilities: { tools: true, reasoning: false, requiresApiKey: true, images: true },

    async *streamChat(request) {
      const { system, contents } = toGeminiContents(request.messages)

      const body: Record<string, unknown> = { contents }
      if (system) body.systemInstruction = { parts: [{ text: system }] }

      const generationConfig: Record<string, unknown> = {}
      if (request.temperature !== undefined) generationConfig.temperature = request.temperature
      if (request.maxTokens !== undefined) generationConfig.maxOutputTokens = request.maxTokens
      if (Object.keys(generationConfig).length > 0) body.generationConfig = generationConfig

      if (request.tools?.length) {
        body.tools = [
          {
            functionDeclarations: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parameters: tool.parameters
            }))
          }
        ]
      }

      const url = `${joinUrl(config.baseUrl, `/v1beta/models/${request.model}:streamGenerateContent`)}?alt=sse`
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': config.apiKey
        },
        body: JSON.stringify(body),
        signal: request.signal
      })
      await ensureResponseOk(response, 'Gemini')

      let finishReason = 'stop'
      let usage: {
        promptTokens: number
        completionTokens: number
        totalTokens: number
        cachedTokens: number
        cacheWriteTokens: number
      } | null = null
      // Gemini 的工具调用没有 id，这里自增生成一个稳定标识
      let callSequence = 0

      for await (const event of iterateSse(response)) {
        const payload = JSON.parse(event.data) as GeminiStreamPayload

        for (const part of payload.candidates?.[0]?.content?.parts ?? []) {
          if (part.text) {
            yield { type: 'text', delta: part.text }
          }
          if (part.functionCall?.name) {
            callSequence += 1
            yield {
              type: 'tool_call',
              call: {
                id: `call_${request.model}_${callSequence}`,
                name: part.functionCall.name,
                arguments: JSON.stringify(part.functionCall.args ?? {})
              }
            }
          }
        }

        if (payload.candidates?.[0]?.finishReason) {
          finishReason = payload.candidates[0].finishReason ?? finishReason
        }

        if (payload.usageMetadata) {
          usage = {
            promptTokens: payload.usageMetadata.promptTokenCount ?? 0,
            completionTokens: payload.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: payload.usageMetadata.totalTokenCount ?? 0,
            // 隐式缓存同样是服务端自动生效的，这里只做记录
            cachedTokens: payload.usageMetadata.cachedContentTokenCount ?? 0,
            cacheWriteTokens: 0
          }
        }
      }

      if (usage) yield { type: 'usage', usage }
      yield { type: 'done', finishReason }
    }
  }
}

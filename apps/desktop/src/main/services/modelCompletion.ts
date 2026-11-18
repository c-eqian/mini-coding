import type { ChatMessage, createProvider } from '@mini-coding/llm'

export type LlmProvider = ReturnType<typeof createProvider>

/**
 * 把一次流式回答收成完整文本。
 * 摘要与记忆提炼都是「问一次模型、拿一段文字」的场景，不需要推送给界面。
 */
export async function completeText(
  provider: LlmProvider,
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal
): Promise<string> {
  let text = ''

  for await (const chunk of provider.streamChat({ model, messages, signal })) {
    if (chunk.type === 'text') text += chunk.delta
  }

  return text.trim()
}

import type { TestResult } from '@mini-coding/shared'
import { createProvider } from './registry'
import type { ProviderConfig } from './types'

const DEFAULT_TIMEOUT_MS = 20000

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 发一条最小请求验证配置是否可用。
 * 只判断能否正常拿到响应，不关心回答质量；失败原因原样带回，便于在界面上直接展示。
 */
export async function testConnection(
  config: ProviderConfig,
  model: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<TestResult> {
  const provider = createProvider(config)

  if (provider.capabilities.requiresApiKey && config.apiKey.length === 0) {
    return { ok: false, latencyMs: 0, message: '该供应商需要填写 API Key' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const startedAt = Date.now()

  let sample = ''
  let received = false

  try {
    const stream = provider.streamChat({
      model,
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 16,
      signal: controller.signal
    })

    for await (const chunk of stream) {
      if (chunk.type === 'text') {
        sample += chunk.delta
        received = true
        break
      }
      if (chunk.type === 'done') {
        received = true
        break
      }
    }
  } catch (error) {
    if (!received) {
      const message = controller.signal.aborted
        ? `请求超时（${timeoutMs} ms）`
        : toMessage(error)
      return { ok: false, latencyMs: Date.now() - startedAt, message }
    }
  } finally {
    clearTimeout(timer)
    // 拿到结果就结束连接，避免继续消耗额度
    controller.abort()
  }

  return {
    ok: true,
    latencyMs: Date.now() - startedAt,
    sample: sample.trim().slice(0, 120)
  }
}

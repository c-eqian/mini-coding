import type { ModelListResult, ProviderId } from '@mini-coding/shared'
import type { ProviderConfig } from './types'
import { joinUrl } from './url'

const DEFAULT_TIMEOUT_MS = 20_000
/** 有的服务会返回上百个模型，截断避免把界面撑爆 */
const MAX_MODELS = 300

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function pickStrings(values: unknown[], key: string): string[] {
  return values
    .map((item) => asRecord(item)[key])
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
}

interface ModelEndpoint {
  url: (baseUrl: string) => string
  headers: (apiKey: string) => Record<string, string>
  /** 从各家不同的返回结构里挑出模型标识 */
  pick: (payload: unknown) => string[]
}

/** OpenAI 兼容与 Anthropic 都用 data[].id */
const pickDataIds = (payload: unknown): string[] => pickStrings(asArray(asRecord(payload).data), 'id')

const endpoints: Record<ProviderId, ModelEndpoint> = {
  openai: {
    url: (baseUrl) => joinUrl(baseUrl, '/models'),
    headers: (apiKey): Record<string, string> =>
      apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    pick: pickDataIds
  },
  anthropic: {
    url: (baseUrl) => joinUrl(baseUrl, '/v1/models'),
    headers: (apiKey) => ({ 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }),
    pick: pickDataIds
  },
  gemini: {
    url: (baseUrl) => `${joinUrl(baseUrl, '/v1beta/models')}?pageSize=200`,
    headers: (apiKey) => ({ 'x-goog-api-key': apiKey }),
    pick: (payload) =>
      pickStrings(asArray(asRecord(payload).models), 'name').map((name) =>
        name.replace(/^models\//, '')
      )
  },
  ollama: {
    url: (baseUrl) => joinUrl(baseUrl, '/api/tags'),
    headers: () => ({}),
    pick: (payload) => pickStrings(asArray(asRecord(payload).models), 'name')
  }
}

/**
 * 向模型服务要一份可用模型清单。
 * 各家协议都有对应的列模型接口，这里按供应商分别取，失败原因原样带回便于界面展示。
 */
export async function fetchModelList(
  config: ProviderConfig,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<ModelListResult> {
  const endpoint = endpoints[config.providerId]
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(endpoint.url(config.baseUrl), {
      headers: endpoint.headers(config.apiKey),
      signal: controller.signal
    })

    if (!response.ok) {
      return {
        ok: false,
        models: [],
        message: `获取失败：HTTP ${response.status} ${response.statusText}`.trim()
      }
    }

    const models = [...new Set(endpoint.pick(await response.json()))].sort((a, b) =>
      a.localeCompare(b)
    )

    if (models.length === 0) {
      return { ok: false, models: [], message: '接口没有返回任何模型，该服务可能不支持模型列表' }
    }

    return { ok: true, models: models.slice(0, MAX_MODELS) }
  } catch (error) {
    const message = controller.signal.aborted
      ? `请求超时（${timeoutMs} ms）`
      : error instanceof Error
        ? error.message
        : String(error)

    return { ok: false, models: [], message }
  } finally {
    clearTimeout(timer)
  }
}

import type { WebSearchHit, WebSearchRunner } from '@mini-coding/agent-core'
import {
  defaultWebToolsSetting,
  webToolsSettingSchema,
  type WebToolsSetting
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'

const SETTINGS_KEY = 'webTools.settings'
/** 摘要最多留这么多字符，免得检索结果本身就吃掉半屏上下文 */
const MAX_SNIPPET_CHARS = 500
const SEARCH_TIMEOUT_MS = 15_000

export function getWebToolsSetting(): WebToolsSetting {
  const parsed = webToolsSettingSchema.safeParse(readPreference<unknown>(SETTINGS_KEY))
  return parsed.success ? parsed.data : defaultWebToolsSetting()
}

export function saveWebToolsSetting(input: WebToolsSetting): WebToolsSetting {
  const setting = webToolsSettingSchema.parse(input)
  writePreference(SETTINGS_KEY, setting)
  return setting
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * 从常见返回形状里取结果。
 * SearXNG 的 /search?format=json 与几家常见的检索 API 都是 `results` 数组，
 * 字段名在 title / url / content 或 snippet 之间摆动，这里都认。
 */
function parseHits(payload: unknown): WebSearchHit[] {
  const results =
    payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown }).results)
      ? ((payload as { results: unknown[] }).results ?? [])
      : []

  return results
    .map((entry) => {
      const item = (entry ?? {}) as Record<string, unknown>
      const url = asText(item.url) || asText(item.link)
      const title = asText(item.title) || url
      const snippet = (asText(item.content) || asText(item.snippet) || asText(item.description)).slice(
        0,
        MAX_SNIPPET_CHARS
      )

      return { title, url, snippet }
    })
    .filter((hit) => hit.url.length > 0)
}

/** 只有开启并且填了地址时才注入检索能力；否则相关工具不会被注册 */
export function createWebSearchRunner(): WebSearchRunner | null {
  const setting = getWebToolsSetting()
  if (!setting.enabled || !setting.searchUrl.trim()) return null

  return {
    async search(query, limit) {
      const template = setting.searchUrl.trim()
      const url = template.includes('{query}')
        ? template.replace('{query}', encodeURIComponent(query))
        : `${template}${template.includes('?') ? '&' : '?'}q=${encodeURIComponent(query)}`

      const response = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS)
      })

      if (!response.ok) throw new Error(`检索服务返回 HTTP ${response.status}`)

      return parseHits(await response.json()).slice(0, limit)
    }
  }
}

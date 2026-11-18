/**
 * 各协议返回体的解析工具。
 * 不引入厂商 SDK，统一按 fetch + 逐行读取实现，便于控制细节与后续扩展。
 */

/** 逐行读取响应体，兼容 CRLF 与结尾无换行的情况 */
async function* iterateLines(response: Response): AsyncGenerator<string> {
  const body = response.body
  if (!body) return

  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      let breakIndex = buffer.indexOf('\n')
      while (breakIndex !== -1) {
        yield buffer.slice(0, breakIndex).replace(/\r$/, '')
        buffer = buffer.slice(breakIndex + 1)
        breakIndex = buffer.indexOf('\n')
      }
    }

    if (buffer.length > 0) yield buffer.replace(/\r$/, '')
  } finally {
    reader.releaseLock()
  }
}

export interface SseEvent {
  event?: string
  data: string
}

/** 解析 Server-Sent Events 流（OpenAI / Anthropic / Gemini 使用） */
export async function* iterateSse(response: Response): AsyncGenerator<SseEvent> {
  let event: string | undefined
  let dataLines: string[] = []

  const flush = (): SseEvent | null => {
    if (dataLines.length === 0) return null
    return { event, data: dataLines.join('\n') }
  }

  for await (const line of iterateLines(response)) {
    // 空行代表一条事件结束
    if (line === '') {
      const parsed = flush()
      if (parsed) yield parsed
      event = undefined
      dataLines = []
      continue
    }

    // 以冒号开头的是注释 / 心跳
    if (line.startsWith(':')) continue

    const separatorIndex = line.indexOf(':')
    const field = separatorIndex === -1 ? line : line.slice(0, separatorIndex)
    const rawValue = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1)
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue

    if (field === 'event') {
      event = value
    } else if (field === 'data') {
      dataLines.push(value)
    }
  }

  const trailing = flush()
  if (trailing) yield trailing
}

/** 解析按行分隔的 JSON 流（Ollama 使用） */
export async function* iterateJsonLines(response: Response): AsyncGenerator<unknown> {
  for await (const line of iterateLines(response)) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    yield JSON.parse(trimmed)
  }
}

/** 响应码非 2xx 时抛出带响应体摘要的错误，便于在界面上直接展示 */
export async function ensureResponseOk(response: Response, providerLabel: string): Promise<void> {
  if (response.ok) return

  const detail = await response.text().catch(() => '')
  const summary = detail.trim().slice(0, 300)
  throw new Error(
    `${providerLabel} 请求失败（HTTP ${response.status}）${summary ? `：${summary}` : ''}`
  )
}

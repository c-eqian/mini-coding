/** 参数里的关键字段，用于在折叠状态下显示一行摘要 */
const HINT_KEYS = ['path', 'command', 'pattern', 'cwd']

/** 把模型给出的参数 JSON 格式化后展示 */
export function formatToolArgs(raw: string): string {
  if (!raw.trim()) return '（无参数）'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

/** 从参数里挑一个最能说明这次调用在做什么的值 */
export function describeToolArgs(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    for (const key of HINT_KEYS) {
      const value = parsed[key]
      if (typeof value === 'string' && value) return value
    }
    const first = Object.values(parsed).find((value) => typeof value === 'string')
    return typeof first === 'string' ? first : ''
  } catch {
    return raw.slice(0, 80)
  }
}

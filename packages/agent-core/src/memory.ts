import type { ChatMessage } from '@mini-coding/llm'

/** 单个条目与条目总数的上限，避免把提示撑爆 */
const MAX_ENTRY_CHARS = 200
const MAX_ENTRIES = 60
/** 一次提炼最多接受的新条目 */
const MAX_NEW_ENTRIES = 5

export const MEMORY_SYSTEM_PROMPT = [
  '你负责从一轮对话里提炼值得长期记住的项目信息。',
  '只记录稳定、可复用的内容，例如：项目使用的技术栈与命令、代码风格约定、',
  '用户明确表达过的偏好、需要长期遵守的约束、目录或模块的特殊约定。',
  '不要记录：一次性的操作过程、寒暄、临时状态、与项目无关的闲聊、',
  '以及从代码里一眼就能看出来的事实。',
  '',
  '输出一个 JSON 数组，每项是一条不超过 60 字的短句；没有值得记录的内容就输出 []。',
  '不要在数组之外输出任何文字。'
].join('\n')

/** 把需要判断的一轮对话交给模型 */
export function buildMemoryMessages(user: string, assistant: string): ChatMessage[] {
  return [
    { role: 'system', content: MEMORY_SYSTEM_PROMPT },
    {
      role: 'user',
      content: ['用户说：', user, '', '助手回答：', assistant].join('\n')
    }
  ]
}

function normalize(entry: string): string {
  return entry
    .replace(/^[-*\s]+/, '')
    .replace(/[。；;]+$/, '')
    .trim()
    .toLowerCase()
}

/** 从模型输出里解析候选条目；解析不出来就当作没有 */
export function parseMemoryCandidates(text: string): string[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end <= start) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return []
  }

  if (!Array.isArray(parsed)) return []

  const result: string[] = []
  for (const item of parsed) {
    if (typeof item !== 'string') continue

    const cleaned = item.replace(/^[-*\s]+/, '').trim()
    if (!cleaned) continue

    result.push(cleaned.slice(0, MAX_ENTRY_CHARS))
    if (result.length >= MAX_NEW_ENTRIES) break
  }

  return result
}

/** 与已有条目去重后合并，返回合并结果与真正新增的部分 */
export function mergeMemoryEntries(
  existing: string[],
  candidates: string[]
): { entries: string[]; added: string[] } {
  const entries = [...existing]
  const seen = new Set(existing.map(normalize))
  const added: string[] = []

  for (const candidate of candidates) {
    const key = normalize(candidate)
    if (!key || seen.has(key)) continue

    seen.add(key)
    entries.push(candidate)
    added.push(candidate)
  }

  // 超出上限时丢掉最早的条目，新沉淀的更贴近当前工作
  return { entries: entries.slice(-MAX_ENTRIES), added }
}

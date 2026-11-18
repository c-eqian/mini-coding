import type { ChatMessage } from '@mini-coding/llm'

/** 单条消息在 token 估算里额外计入的结构开销 */
const PER_MESSAGE_OVERHEAD = 8
/** 送进总结模型的单条消息上限，工具输出可能很长 */
const MAX_TRANSCRIPT_ENTRY_CHARS = 4000
/** 整段待总结内容的上限 */
const MAX_TRANSCRIPT_CHARS = 120_000

/**
 * 粗略估算 token 数。
 * 中日韩字符基本一字一 token，其余按四字符一 token，用来判断是否需要压缩够用了。
 */
export function estimateTokens(text: string): number {
  let wide = 0
  let narrow = 0

  for (const char of text) {
    if (/[\u3000-\u9fff\uff00-\uffef]/.test(char)) wide += 1
    else narrow += 1
  }

  return wide + Math.ceil(narrow / 4)
}

export function estimateMessagesTokens(messages: ChatMessage[]): number {
  return messages.reduce(
    (total, message) => total + estimateTokens(message.content) + PER_MESSAGE_OVERHEAD,
    0
  )
}

/** 参与压缩切分的消息只需要角色与工具调用这两项信息 */
interface CompactableMessage {
  role: string
  toolCalls?: unknown[] | null
}

/**
 * 把历史拆成「可以压缩的前缀」与「必须原样保留的最近若干轮」。
 * 轮次以用户消息为起点，切分点落在用户消息之前，避免工具调用与结果被拆散。
 */
export function splitForCompaction<T extends CompactableMessage>(
  messages: T[],
  keepRecentTurns: number
): { older: T[]; recent: T[] } {
  const userIndexes = messages
    .map((message, index) => (message.role === 'user' ? index : -1))
    .filter((index) => index >= 0)

  if (userIndexes.length <= keepRecentTurns) return { older: [], recent: [...messages] }

  const splitAt = userIndexes[userIndexes.length - keepRecentTurns]
  const older = messages.slice(0, splitAt)
  const recent = messages.slice(splitAt)

  // 兜底：前缀末尾若留着没有结果的工具调用，一并挪到保留区，避免出现孤立的调用
  while (older.length > 0) {
    const last = older[older.length - 1]
    if (last.role === 'assistant' && last.toolCalls && last.toolCalls.length > 0) {
      recent.unshift(older.pop() as T)
      continue
    }
    break
  }

  return { older, recent }
}

export const COMPACTION_SYSTEM_PROMPT = [
  '你是对话压缩助手。把给定的一段对话压缩成一份上下文摘要，供后续继续对话使用。',
  '摘要需要保留：',
  '1. 用户的目标，以及已经确认过的约束或偏好；',
  '2. 已经完成的改动，包含涉及的文件路径与关键决定；',
  '3. 尚未完成的事项与下一步；',
  '4. 对继续工作仍然有用的具体信息（命令、路径、接口名等）。',
  '已经过时或无关的寒暄、重复内容一律省略。直接输出摘要正文，不要开场白，也不要复述要求。'
].join('\n')

function renderRole(message: ChatMessage): string {
  if (message.role === 'user') return '用户'
  if (message.role === 'assistant') return '助手'
  if (message.role === 'tool') return '工具结果'
  return '系统'
}

/** 把历史渲染成待总结的文本，过长时截断并注明 */
export function renderTranscript(messages: ChatMessage[]): string {
  const lines: string[] = []
  let total = 0

  for (const message of messages) {
    const content =
      message.content.length > MAX_TRANSCRIPT_ENTRY_CHARS
        ? `${message.content.slice(0, MAX_TRANSCRIPT_ENTRY_CHARS)}\n…（本条过长已截断）`
        : message.content

    const calls = message.toolCalls?.length
      ? `\n（发起工具调用：${message.toolCalls.map((call) => call.name).join('、')}）`
      : ''

    const block = `${renderRole(message)}：${content}${calls}`
    if (total + block.length > MAX_TRANSCRIPT_CHARS) {
      lines.push('…（更早的内容过长，已省略）')
      break
    }

    total += block.length
    lines.push(block)
  }

  return lines.join('\n\n')
}

/** 构造一次总结请求；已有摘要时一并带上，形成滚动摘要 */
export function buildCompactionMessages(
  previousSummary: string | null,
  older: ChatMessage[]
): ChatMessage[] {
  const parts: string[] = []

  if (previousSummary) {
    parts.push('这是上一次的摘要，请在此基础上补充新内容：')
    parts.push(previousSummary)
    parts.push('')
  }

  parts.push('需要压缩的对话：')
  parts.push(renderTranscript(older))

  return [
    { role: 'system', content: COMPACTION_SYSTEM_PROMPT },
    { role: 'user', content: parts.join('\n') }
  ]
}

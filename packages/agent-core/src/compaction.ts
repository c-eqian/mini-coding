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

/** 最近这部分工具输出原样保留，避免刚用完的结果被裁掉 */
const DEFAULT_PRUNE_PROTECT_TOKENS = 40_000
/** 可裁剪量太小时不动手，免得每轮都在边界上抖动 */
const DEFAULT_PRUNE_MIN_TOKENS = 20_000

/** 被裁剪的工具输出替换成的占位说明；原文仍留在消息表里，需要时可重新调用工具 */
export function prunedToolOutput(chars: number): string {
  return `（早期工具输出已省略，原 ${chars} 字符；如仍需要请重新调用对应工具获取）`
}

export interface PruneResult<T> {
  messages: T[]
  /** 本次裁剪掉的估算 token 数 */
  prunedTokens: number
  /** 被裁剪的工具输出条数 */
  prunedCount: number
}

/**
 * 裁剪过期的工具输出。
 * 工具结果往往是上下文里最占地方的部分，而且越早的越可能已经没用；
 * 这里把「最近 protectTokens 之外」的工具输出换成占位说明，其余消息原样保留。
 * 只改 content、不改结构，工具调用与结果仍一一对应。
 */
export function pruneToolOutputs<T extends { role: string; content: string }>(
  messages: T[],
  options: { protectTokens?: number; minPruneTokens?: number } = {}
): PruneResult<T> {
  const protectTokens = options.protectTokens ?? DEFAULT_PRUNE_PROTECT_TOKENS
  const minPruneTokens = options.minPruneTokens ?? DEFAULT_PRUNE_MIN_TOKENS

  // 从最新往前数，累计工具输出直到预算用完；cutoff 是最早一条保留的工具输出下标
  let kept = 0
  let cutoff = messages.length

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role !== 'tool') continue

    const tokens = estimateTokens(messages[index].content)
    // 单条就超预算时也要保留它自己，否则最新的大结果会被立即裁掉
    if (kept > 0 && kept + tokens > protectTokens) break

    kept += tokens
    cutoff = index
  }

  // 先看可裁量够不够，避免为了一点点收益改动大量消息
  let prunable = 0
  for (let index = 0; index < cutoff; index += 1) {
    if (messages[index].role === 'tool') prunable += estimateTokens(messages[index].content)
  }

  if (prunable < minPruneTokens) {
    return { messages: [...messages], prunedTokens: 0, prunedCount: 0 }
  }

  let prunedTokens = 0
  let prunedCount = 0

  const next = messages.map((message, index) => {
    if (index >= cutoff || message.role !== 'tool') return message

    const tokens = estimateTokens(message.content)
    if (tokens === 0) return message

    prunedTokens += tokens
    prunedCount += 1
    return { ...message, content: prunedToolOutput(message.content.length) }
  })

  return { messages: next, prunedTokens, prunedCount }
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
  '你是上下文压缩助手。把给定的一段对话压缩成一份结构化的上下文摘要，供后续继续对话使用。',
  '请严格按下面的小节输出，每一节都要有，没有内容的写「无」：',
  '',
  '## 目标与约束',
  '用户要达成什么，以及已经确认的约束、偏好或技术规则。',
  '',
  '## 已完成的改动',
  '涉及的文件路径，以及为什么这样改（关键决定与取舍）。',
  '',
  '## 关键事实',
  '后续仍会用到的命令、路径、接口名、报错信息与结论。',
  '',
  '## 未完成与下一步',
  '尚未完成的事项，以及接下来应当做的一步。',
  '',
  '已有上一份摘要时，必须把其中仍然有效的信息整合进来，不要丢失既有目标、约束或已完成的工作。',
  '省略寒暄与重复内容。直接输出摘要正文，不要开场白，也不要复述要求。'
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

/** 自我校验的提示：让模型复查摘要有没有漏掉关键信息 */
export const COMPACTION_VERIFY_PROMPT = [
  '请严格检查上面这份摘要。',
  '是否遗漏了具体的文件路径、命令、接口名、报错、用户约束，或者把关键决定写模糊了？',
  '如果有遗漏或可以更准确，输出一份改进后的完整摘要；否则原样重复上面的摘要。',
  '只输出摘要正文，不要解释。'
].join('\n')

/** 在既有总结对话之后追加一轮，让模型复查并改进摘要 */
export function buildCompactionVerificationMessages(
  summaryMessages: ChatMessage[],
  summary: string
): ChatMessage[] {
  return [
    ...summaryMessages,
    { role: 'assistant', content: summary },
    { role: 'user', content: COMPACTION_VERIFY_PROMPT }
  ]
}

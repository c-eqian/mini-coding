import {
  buildCompactionMessages,
  buildCompactionVerificationMessages,
  buildSystemPromptParts,
  estimateMessagesTokens,
  estimateTokens,
  pruneToolOutputs,
  WEB_TOOL_NAMES,
  readReferencedFiles,
  splitForCompaction,
  type SystemPromptPartId
} from '@mini-coding/agent-core'
import { createProvider, type ChatMessage, type ImagePart } from '@mini-coding/llm'
import {
  compactionSettingsSchema,
  extractFileRefs,
  extractImageRefs,
  stripImageRefs,
  resolveContextWindow,
  type CompactionResult,
  type CompactionSettings,
  type CompactionState,
  type ContextBreakdown,
  type ContextUsage,
  type Message,
  type Session
} from '@mini-coding/shared'
import { readAttachment } from './attachmentService'
import {
  clearCompaction,
  defaultCompactionSettings,
  findCompaction,
  saveCompaction,
  type StoredCompaction
} from '../storage/compactionRepository'
import { listMessages } from '../storage/messageRepository'
import { findModelConfig } from '../storage/modelConfigRepository'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { findProject } from '../storage/projectRepository'
import { findSession } from '../storage/sessionRepository'
import { readMemoryEntries } from './memoryService'
import { completeText } from './modelCompletion'
import { readSkillInstructions } from './skillService'
import { estimateToolSchemaTokens } from './toolSchema'

const SETTINGS_KEY = 'compaction.settings'

/** 组装好、可以直接交给模型的一轮上下文 */
export interface PreparedContext {
  systemPrompt: string
  chatMessages: ChatMessage[]
  /** 系统提示与对话内容的估算 token 合计 */
  estimatedTokens: number
  /** 估算的分项，供上下文用量展示 */
  breakdown: ContextBreakdown
  summary: string | null
  /** 本次是否刚做过压缩 */
  compacted: boolean
  /** 本次压缩覆盖的消息条数；没有压缩时为 0 */
  compressedCount: number
  /** 实际生效的压缩触发线，运行中据此判断上下文是否逼近上限 */
  limitTokens: number
}

export function getCompactionSettings(): CompactionSettings {
  const stored = readPreference<Partial<CompactionSettings>>(SETTINGS_KEY)
  const parsed = compactionSettingsSchema.safeParse({ ...defaultCompactionSettings(), ...stored })

  return parsed.success ? parsed.data : defaultCompactionSettings()
}

export function saveCompactionSettings(input: CompactionSettings): CompactionSettings {
  const settings = compactionSettingsSchema.parse(input)
  writePreference(SETTINGS_KEY, settings)
  return settings
}

/**
 * 自动压缩的触发线。
 * 窗口大小可用（用户手填或内置表命中）时按比例算，不同模型各自按容量触发；
 * 窗口只是默认兜底、说明我们并不真的知道它多大时，退回用户设的绝对阈值。
 */
function compactionLimit(session: Session, settings: CompactionSettings): number {
  const config = session.modelConfigId ? findModelConfig(session.modelConfigId) : null
  const model = session.model ?? config?.model ?? config?.models[0] ?? null
  const window = resolveContextWindow(config, model)

  if (window.source === 'default') return settings.threshold
  return Math.round(window.tokens * settings.thresholdRatio)
}

/** 只保留可见消息；回退隐藏的部分不参与上下文 */
function visibleMessages(sessionId: string): Message[] {
  return listMessages(sessionId).filter((message) => !message.hidden)
}

/**
 * 取当前生效的摘要。
 * 摘要边界已经不在可见消息里（例如回退过）时整体作废，避免摘要描述的是已经被丢弃的内容。
 */
function activeCompaction(sessionId: string): StoredCompaction | null {
  const compaction = findCompaction(sessionId)
  if (!compaction) return null

  const found = visibleMessages(sessionId).some(
    (message) => message.id === compaction.throughMessageId
  )
  if (found) return compaction

  clearCompaction(sessionId)
  return null
}

/** 摘要之后仍需原样发送的消息 */
function messagesAfter(sessionId: string, throughMessageId: string | null): Message[] {
  const visible = visibleMessages(sessionId)
  if (!throughMessageId) return visible

  const index = visible.findIndex((message) => message.id === throughMessageId)
  return index < 0 ? visible : visible.slice(index + 1)
}

/** 首轮任务定义注入时的长度上限，避免用户一上来贴了大段内容把锚点变成负担 */
const TASK_ANCHOR_LIMIT = 2000

/**
 * 压缩之后，把会话最初的任务定义原文取出来作为目标锚点。
 * 摘要难免会稀释「最初到底要做什么」，单独保留一份原文最稳。
 * 若这条消息本身仍在保留区里（还没被压缩），就不用重复注入。
 */
function taskAnchor(sessionId: string, retained: Message[]): string | null {
  const first = visibleMessages(sessionId).find((message) => message.role === 'user')
  if (!first) return null
  if (retained.some((message) => message.id === first.id)) return null

  const text =
    first.content.length > TASK_ANCHOR_LIMIT
      ? `${first.content.slice(0, TASK_ANCHOR_LIMIT)}\n…（首轮任务定义过长已截断）`
      : first.content

  return text.trim() || null
}

/** 工具调用没有留下结果时的占位说明：中断或出错会让调用与结果脱节 */
const MISSING_TOOL_RESULT = '（该工具调用没有执行完成，没有结果）'

/**
 * 补齐缺失的工具结果。
 * 中断或出错时，assistant 的工具调用可能已经落库、结果还没落库；
 * OpenAI / Anthropic 都要求每个工具调用都有对应的结果，缺一条整个请求就会被拒绝。
 * 每个 call.id 必须各有一条结果，所以这里逐条补，不做合并。
 */
function repairToolResults(messages: ChatMessage[]): ChatMessage[] {
  const answered = new Set<string>()
  for (const message of messages) {
    if (message.role === 'tool' && message.toolCallId) answered.add(message.toolCallId)
  }

  const repaired: ChatMessage[] = []

  for (const message of messages) {
    repaired.push(message)

    if (message.role !== 'assistant' || !message.toolCalls?.length) continue

    for (const call of message.toolCalls) {
      if (answered.has(call.id)) continue
      answered.add(call.id)
      repaired.push({ role: 'tool', toolCallId: call.id, content: MISSING_TOOL_RESULT })
    }
  }

  return repaired
}

/** 把落库的消息还原成模型可用的对话历史 */
export function toChatMessages(
  history: Message[],
  options?: { images: boolean; loaded: Map<string, ImagePart> }
): ChatMessage[] {
  const messages: ChatMessage[] = []

  for (const item of history) {
    // 系统提示每次由本地重新构造，历史里的 system 不再重复发送
    if (item.role === 'system') continue

    if (item.role === 'tool') {
      messages.push({
        role: 'tool',
        content: item.content,
        toolCallId: item.toolCallId ?? undefined
      })
      continue
    }

    if (item.role === 'assistant') {
      // 没有内容也没有工具调用的空轮次不回传给模型
      if (!item.content && !item.toolCalls) continue

      messages.push({
        role: 'assistant',
        content: item.content,
        toolCalls: item.toolCalls ?? undefined
      })
      continue
    }

    const refs = options ? extractImageRefs(item.content) : []
    const attached = options?.images
      ? refs.map((ref) => options.loaded.get(ref)).filter((image): image is ImagePart => Boolean(image))
      : []

    if (refs.length > 0 && attached.length === 0) {
      // 图片发不出去时如实说明，别让模型对着一条路径猜
      messages.push({
        role: 'user',
        content: `${item.content}\n（有 ${refs.length} 张图片没有随消息发送：${
          options?.images ? '附件读取失败' : '当前模型不支持图片输入'
        }，请只依据文字与路径回答。）`
      })
      continue
    }

    messages.push({
      role: 'user',
      content: refs.length > 0 ? stripImageRefs(item.content) : item.content,
      images: attached.length > 0 ? attached : undefined
    })
  }

  return repairToolResults(messages)
}

/** 会话所用的供应商是否能把图片带给模型；拿不准时按不支持处理 */
function supportsImages(modelConfigId: string | null): boolean {
  if (!modelConfigId) return false

  const modelConfig = findModelConfig(modelConfigId)
  if (!modelConfig) return false

  try {
    return createProvider({
      providerId: modelConfig.providerId,
      baseUrl: modelConfig.baseUrl,
      apiKey: modelConfig.apiKey
    }).capabilities.images
  } catch {
    return false
  }
}

/** 把历史里引用到的图片读成 base64，同一张只读一次 */
async function loadImages(history: Message[]): Promise<Map<string, ImagePart>> {
  const loaded = new Map<string, ImagePart>()

  for (const message of history) {
    if (message.role !== 'user') continue

    for (const ref of extractImageRefs(message.content)) {
      if (loaded.has(ref)) continue
      const image = await readAttachment(ref)
      if (image) loaded.set(ref, image)
    }
  }

  return loaded
}
/** 最后一条用户消息里 @ 引用的文件；重试时复用同一条消息，自然拿到同样的引用 */
function lastUserRefs(messages: Message[]): string[] {
  const last = [...messages].reverse().find((message) => message.role === 'user')
  return last ? extractFileRefs(last.content) : []
}

/** 按当前摘要、技能与引用文件组装上下文，并给出估算 token 与分项 */
async function assemble(
  sessionId: string,
  skillIds: string[] = [],
  toolTokens = 0
): Promise<PreparedContext> {
  const session = findSession(sessionId)
  if (!session) throw new Error('会话不存在')

  const project = session.projectId ? findProject(session.projectId) : null
  const skills = await readSkillInstructions(skillIds, project?.path ?? null)
  const memory = await readMemoryEntries(project?.path ?? null)
  const compaction = activeCompaction(sessionId)

  // 先裁掉过期的工具输出：工具结果最占地方，越早的越可能已经用不上。
  // 只改发送出去的内容，消息表保持原样，需要时让模型重新调用工具即可。
  const history = pruneToolOutputs(
    messagesAfter(sessionId, compaction?.throughMessageId ?? null)
  ).messages
  // 压缩过就把最初的任务定义单独锚定进提示，避免多轮摘要后丢了总目标
  const task = compaction ? taskAnchor(sessionId, history) : null
  // 引用文件从最后一条用户消息里现取：与输入框插入路径用的是同一套识别
  const referenced = await readReferencedFiles(lastUserRefs(history), project?.path ?? null)

  const parts = buildSystemPromptParts({
    projectName: project?.name,
    projectPath: project?.path,
    skills: skills.length > 0 ? skills : undefined,
    memory,
    task,
    summary: compaction?.summary ?? null,
    files: referenced.length > 0 ? referenced : undefined
  })
  const tokensOf = (id: SystemPromptPartId): number => {
    const part = parts.find((item) => item.id === id)
    return part ? estimateTokens(part.text) : 0
  }

  const chatMessages = toChatMessages(history, {
    // 图片能不能发取决于供应商；不支持的走降级分支，正文里会说明
    images: supportsImages(session.modelConfigId),
    loaded: await loadImages(history)
  })

  // 联网抓回来的正文单独列出来：它是外部内容，最容易一下子吃满上下文。
  // 归属靠工具调用 id 反查名字，历史里的分项之和因此仍然等于总量。
  const toolNameById = new Map<string, string>()
  for (const message of history) {
    for (const call of message.toolCalls ?? []) toolNameById.set(call.id, call.name)
  }

  const webTokens = history.reduce((sum, message) => {
    if (message.role !== 'tool' || !message.toolCallId) return sum

    const name = toolNameById.get(message.toolCallId)
    const isWeb = name ? (WEB_TOOL_NAMES as readonly string[]).includes(name) : false
    return isWeb ? sum + estimateTokens(message.content) : sum
  }, 0)

  const historyTokens = estimateMessagesTokens(chatMessages)

  const breakdown: ContextBreakdown = {
    base: tokensOf('base'),
    project: tokensOf('project'),
    task: tokensOf('task'),
    summary: tokensOf('summary'),
    memory: tokensOf('memory'),
    skills: tokensOf('skills'),
    files: tokensOf('files'),
    web: webTokens,
    history: Math.max(0, historyTokens - webTokens),
    tools: toolTokens
  }

  return {
    systemPrompt: parts.map((part) => part.text).join(''),
    chatMessages,
    breakdown,
    estimatedTokens: Object.values(breakdown).reduce((sum, value) => sum + value, 0),
    summary: compaction?.summary ?? null,
    compacted: false,
    compressedCount: 0,
    limitTokens: compactionLimit(session, getCompactionSettings())
  }
}

interface CompactionOutcome {
  compacted: boolean
  reason: string | null
  compressedCount: number
}

/**
 * 执行一次压缩：把保留区之前的内容交给模型总结，存成滚动摘要。
 * 只写摘要，不动消息表。
 */
async function compact(
  sessionId: string,
  settings: CompactionSettings,
  signal?: AbortSignal
): Promise<CompactionOutcome> {
  const session = findSession(sessionId)
  if (!session) return { compacted: false, reason: '会话不存在', compressedCount: 0 }

  const compaction = activeCompaction(sessionId)
  const pending = messagesAfter(sessionId, compaction?.throughMessageId ?? null)
  const { older, recent } = splitForCompaction(pending, settings.keepRecentTurns)

  if (older.length === 0 || recent.length === 0) {
    return { compacted: false, reason: '还没有需要压缩的内容', compressedCount: 0 }
  }

  // 总结用的模型：设置里指定的优先，否则沿用会话自己的
  const modelConfigId = settings.summaryModelConfigId ?? session.modelConfigId
  const modelConfig = modelConfigId ? findModelConfig(modelConfigId) : null
  if (!modelConfig) return { compacted: false, reason: '没有可用于总结的模型', compressedCount: 0 }

  const model =
    settings.summaryModel || session.model || modelConfig.model || modelConfig.models[0] || null
  if (!model) return { compacted: false, reason: '总结用的模型还没选定', compressedCount: 0 }

  const provider = createProvider({
    providerId: modelConfig.providerId,
    baseUrl: modelConfig.baseUrl,
    apiKey: modelConfig.apiKey
  })

  const olderMessages = toChatMessages(older)
  const summaryMessages = buildCompactionMessages(compaction?.summary ?? null, olderMessages)
  let summary = await completeText(provider, model, summaryMessages, signal)

  if (!summary) return { compacted: false, reason: '总结没有返回内容', compressedCount: 0 }

  // 可选：再让模型复查一遍，补上遗漏的路径、命令或约束
  if (settings.verifySummary) {
    const verified = await completeText(
      provider,
      model,
      buildCompactionVerificationMessages(summaryMessages, summary),
      signal
    )
    if (verified?.trim()) summary = verified.trim()
  }

  // 摘要没比原文更短就说明这次不该覆盖现有摘要，避免越压越大
  if (estimateTokens(summary) >= estimateMessagesTokens(olderMessages)) {
    return { compacted: false, reason: '摘要没有比原文更短，已跳过', compressedCount: 0 }
  }

  saveCompaction({
    sessionId,
    throughMessageId: older[older.length - 1].id,
    summary,
    compressedCount: older.length,
    model
  })

  return { compacted: true, reason: null, compressedCount: older.length }
}

/**
 * 组装一次生成要用的上下文，必要时先做压缩。
 * 压缩只改变这里送出去的内容，库里存的消息保持原样。
 */
export async function prepareRunContext(input: {
  sessionId: string
  skillIds?: string[]
  signal?: AbortSignal
  /** 工具 schema 的估算占用，由调用方从工具注册表算出 */
  toolTokens?: number
}): Promise<PreparedContext> {
  const settings = getCompactionSettings()
  const baseline = await assemble(input.sessionId, input.skillIds, input.toolTokens ?? 0)

  if (!settings.enabled) return baseline

  // 触发线可能跟着窗口走，所以拿到会话之后才算
  const session = findSession(input.sessionId)
  const limit = session ? compactionLimit(session, settings) : settings.threshold
  if (baseline.estimatedTokens <= limit) return baseline

  const outcome = await compact(input.sessionId, settings, input.signal)
  if (!outcome.compacted) return baseline

  return {
    ...(await assemble(input.sessionId, input.skillIds, input.toolTokens ?? 0)),
    compacted: true,
    compressedCount: outcome.compressedCount
  }
}

/** 设置页与状态显示用的压缩概况；没有会话时只给出设置 */
export async function getCompactionState(
  sessionId: string | null,
  skillIds: string[] = []
): Promise<CompactionState> {
  const settings = getCompactionSettings()

  if (!sessionId) {
    return {
      settings,
      throughMessageId: null,
      summary: null,
      compressedCount: 0,
      updatedAt: null,
      estimatedTokens: 0,
      // 没有会话就没有模型，触发线只能是绝对阈值
      limitTokens: settings.threshold
    }
  }

  const session = findSession(sessionId)
  if (!session) throw new Error('会话不存在')

  const compaction = activeCompaction(sessionId)
  const context = await assemble(sessionId, skillIds, estimateToolSchemaTokens())

  return {
    settings,
    throughMessageId: compaction?.throughMessageId ?? null,
    summary: compaction?.summary ?? null,
    compressedCount: compaction?.compressedCount ?? 0,
    updatedAt: compaction?.updatedAt ?? null,
    estimatedTokens: context.estimatedTokens,
    limitTokens: compactionLimit(session, settings)
  }
}

/** 上一次请求的真实输入量：取最后一条带 usage 的助手消息 */
function lastMeasuredTokens(sessionId: string): number | null {
  const messages = visibleMessages(sessionId)

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const usage = messages[index].usage
    if (usage && usage.promptTokens > 0) return usage.promptTokens
  }

  return null
}

/**
 * 当前会话的上下文占用。
 * 优先用 provider 上报的真实输入量（含工具 schema，最准），没有时退回本地估算。
 */
export async function getContextUsage(
  sessionId: string,
  skillIds: string[] = []
): Promise<ContextUsage> {
  const session = findSession(sessionId)
  if (!session) throw new Error('会话不存在')

  const context = await assemble(sessionId, skillIds, estimateToolSchemaTokens())
  const settings = getCompactionSettings()
  const compaction = activeCompaction(sessionId)

  const modelConfig = session.modelConfigId ? findModelConfig(session.modelConfigId) : null
  const model = session.model ?? modelConfig?.model ?? modelConfig?.models[0] ?? null
  const window = resolveContextWindow(modelConfig, model)

  const measured = lastMeasuredTokens(sessionId)
  const used = measured ?? context.estimatedTokens

  return {
    sessionId,
    measuredTokens: measured,
    estimatedTokens: context.estimatedTokens,
    windowTokens: window.tokens,
    windowSource: window.source,
    // 保留一位小数就够，避免界面上跳来跳去
    percent: window.tokens > 0 ? Math.round((used / window.tokens) * 1000) / 10 : 0,
    source: measured === null ? 'estimated' : 'measured',
    breakdown: context.breakdown,
    compaction: {
      enabled: settings.enabled,
      thresholdTokens: settings.threshold,
      thresholdRatio: settings.thresholdRatio,
      limitTokens: compactionLimit(session, settings),
      compressedCount: compaction?.compressedCount ?? 0,
      updatedAt: compaction?.updatedAt ?? null
    }
  }
}

/** 手动压缩，忽略阈值 */
export async function compactNow(sessionId: string): Promise<CompactionResult> {
  const outcome = await compact(sessionId, getCompactionSettings())

  return {
    compacted: outcome.compacted,
    reason: outcome.reason,
    compressedCount: outcome.compressedCount,
    state: await getCompactionState(sessionId)
  }
}

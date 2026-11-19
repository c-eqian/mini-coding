import { writeFile } from 'node:fs/promises'
import { dialog } from 'electron'
import type {
  UsageBucket,
  UsageExportFormat,
  UsageExportResult,
  UsageSummary,
  UsageTotals
} from '@mini-coding/shared'
import { getDatabase } from '../storage/database'
import { getMainWindow } from '../window'

/** 按天汇总时保留的天数 */
const MAX_DAYS = 30

interface MessageRow {
  session_id: string
  role: string
  content: string
  reasoning: string | null
  tool_calls: string | null
  tool_status: string | null
  usage: string | null
  created_at: number
}

interface SessionRow {
  id: string
  title: string
  project_id: string | null
  /** 会话当前使用的模型与连接，用于按模型汇总 */
  model?: string | null
  model_config_id?: string | null
  config_label?: string | null
}

function parseUsage(value: string | null): {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  cachedTokens: number
  cacheWriteTokens: number
} | null {
  if (!value) return null

  try {
    const parsed = JSON.parse(value) as Partial<UsageTotals>
    return {
      promptTokens: Number(parsed.promptTokens ?? 0),
      completionTokens: Number(parsed.completionTokens ?? 0),
      totalTokens: Number(parsed.totalTokens ?? 0),
      // 老记录里没有这两个字段，读出来就是 0
      cachedTokens: Number(parsed.cachedTokens ?? 0),
      cacheWriteTokens: Number(parsed.cacheWriteTokens ?? 0)
    }
  } catch {
    return null
  }
}

/** 本地时区的日期键，避免跨时区把同一天拆成两天 */
function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function emptyBucket(key: string, label: string): UsageBucket {
  return {
    key,
    label,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    cachedTokens: 0,
    cacheWriteTokens: 0,
    messages: 0
  }
}

/** 按会话与按天汇总 token 与消息数 */
export function getUsageSummary(): UsageSummary {
  const messages = getDatabase()
    .prepare('SELECT session_id, role, content, reasoning, tool_calls, tool_status, usage, created_at FROM messages')
    .all() as MessageRow[]
  const sessions = getDatabase()
    .prepare(
      `SELECT s.id, s.title, s.project_id, s.model, s.model_config_id, mc.label AS config_label
         FROM sessions s
    LEFT JOIN model_configs mc ON mc.id = s.model_config_id`
    )
    .all() as SessionRow[]

  const totals: UsageTotals = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    cachedTokens: 0,
    cacheWriteTokens: 0,
    messages: messages.length,
    sessions: sessions.length,
    measuredTurns: 0,
    unreadableTurns: 0
  }

  const bySession = new Map<string, UsageBucket>()
  const byDay = new Map<string, UsageBucket>()
  const byModel = new Map<string, UsageBucket>()
  const sessionTitles = new Map(sessions.map((session) => [session.id, session.title]))

  // 会话 → 它所属的模型分组；同一个连接下的不同模型分开算
  const sessionModels = new Map(
    sessions.map((session) => [
      session.id,
      {
        key: `${session.model_config_id ?? 'none'}:${session.model ?? 'default'}`,
        label: `${session.config_label ?? '未命名连接'} · ${session.model ?? '默认模型'}`
      }
    ])
  )

  for (const message of messages) {
    const key = message.session_id
    const sessionBucket =
      bySession.get(key) ?? emptyBucket(key, sessionTitles.get(key) ?? '未命名会话')
    sessionBucket.messages += 1
    bySession.set(key, sessionBucket)

    const dayBucketKey = dayKey(message.created_at)
    const dayBucket = byDay.get(dayBucketKey) ?? emptyBucket(dayBucketKey, dayBucketKey)
    dayBucket.messages += 1
    byDay.set(dayBucketKey, dayBucket)

    const modelInfo = sessionModels.get(key)
    const modelBucket = modelInfo
      ? (byModel.get(modelInfo.key) ?? emptyBucket(modelInfo.key, modelInfo.label))
      : null
    if (modelInfo && modelBucket) {
      modelBucket.messages += 1
      byModel.set(modelInfo.key, modelBucket)
    }

    const usage = parseUsage(message.usage)
    if (!usage) {
      // 有 usage 却解析不出来，说明这条统计不到，单独计数以便提示
      if (message.usage !== null) totals.unreadableTurns += 1
      continue
    }

    totals.promptTokens += usage.promptTokens
    totals.completionTokens += usage.completionTokens
    totals.totalTokens += usage.totalTokens
    totals.cachedTokens += usage.cachedTokens
    totals.cacheWriteTokens += usage.cacheWriteTokens
    totals.measuredTurns += 1

    sessionBucket.promptTokens += usage.promptTokens
    sessionBucket.completionTokens += usage.completionTokens
    sessionBucket.totalTokens += usage.totalTokens
    sessionBucket.cachedTokens += usage.cachedTokens
    sessionBucket.cacheWriteTokens += usage.cacheWriteTokens

    dayBucket.promptTokens += usage.promptTokens
    dayBucket.completionTokens += usage.completionTokens
    dayBucket.totalTokens += usage.totalTokens
    dayBucket.cachedTokens += usage.cachedTokens
    dayBucket.cacheWriteTokens += usage.cacheWriteTokens

    if (modelBucket) {
      modelBucket.promptTokens += usage.promptTokens
      modelBucket.completionTokens += usage.completionTokens
      modelBucket.totalTokens += usage.totalTokens
      modelBucket.cachedTokens += usage.cachedTokens
      modelBucket.cacheWriteTokens += usage.cacheWriteTokens
    }
  }

  // 只保留有对话的会话，用量高的排在前面
  const sessionList = [...bySession.values()]
    .filter((bucket) => bucket.messages > 0)
    .sort((left, right) => right.totalTokens - left.totalTokens || right.messages - left.messages)

  const dayList = [...byDay.values()]
    .filter((bucket) => bucket.messages > 0)
    .sort((left, right) => right.key.localeCompare(left.key))
    .slice(0, MAX_DAYS)

  const modelList = [...byModel.values()]
    .filter((bucket) => bucket.messages > 0)
    .sort((left, right) => right.totalTokens - left.totalTokens || right.messages - left.messages)

  return { totals, byDay: dayList, bySession: sessionList, byModel: modelList }
}

function renderMarkdown(session: SessionRow, messages: MessageRow[]): string {
  const lines = [`# ${session.title}`, '', `导出时间：${new Date().toLocaleString()}`, '']

  for (const message of messages) {
    if (message.role === 'user') {
      lines.push(`## 用户`, '', message.content, '')
      continue
    }

    if (message.role === 'assistant') {
      const calls = message.tool_calls ? (JSON.parse(message.tool_calls) as { name: string }[]) : []
      lines.push(`## 助手`, '', message.content || '（没有正文）', '')

      if (calls.length > 0) {
        lines.push(`调用工具：${calls.map((call) => call.name).join('、')}`, '')
      }
      continue
    }

    if (message.role === 'tool') {
      lines.push(`工具结果：`, '', '```', message.content, '```', '')
    }
  }

  return lines.join('\n')
}

/** 导出对话记录；返回 null 表示用户在保存对话框里取消了 */
export async function exportConversation(input: {
  sessionId: string | null
  format: UsageExportFormat
}): Promise<UsageExportResult | null> {
  const database = getDatabase()

  const sessions = (
    input.sessionId
      ? database.prepare('SELECT id, title, project_id FROM sessions WHERE id = ?').all(input.sessionId)
      : database.prepare('SELECT id, title, project_id FROM sessions ORDER BY created_at ASC').all()
  ) as SessionRow[]

  if (sessions.length === 0) {
    return { ok: false, path: null, message: '没有可导出的会话' }
  }

  const stamp = new Date().toISOString().slice(0, 10)
  const defaultName =
    input.sessionId && sessions.length === 1
      ? `${sessions[0].title}-${stamp}.${input.format === 'markdown' ? 'md' : 'json'}`
      : `mini-coding-会话记录-${stamp}.${input.format === 'markdown' ? 'md' : 'json'}`

  const options = {
    title: '导出对话记录',
    defaultPath: defaultName,
    filters:
      input.format === 'markdown'
        ? [{ name: 'Markdown', extensions: ['md'] }]
        : [{ name: 'JSON', extensions: ['json'] }]
  }

  const parent = getMainWindow()
  const picked = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)

  if (picked.canceled || !picked.filePath) return null

  const payload = sessions.map((session) => {
    const messages = database
      .prepare(
        'SELECT session_id, role, content, reasoning, tool_calls, tool_status, usage, created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC'
      )
      .all(session.id) as MessageRow[]

    return { session, messages }
  })

  const content =
    input.format === 'markdown'
      ? payload
          .map((entry) => renderMarkdown(entry.session, entry.messages))
          .join('\n\n---\n\n')
      : JSON.stringify(
          payload.map((entry) => ({
            id: entry.session.id,
            title: entry.session.title,
            messages: entry.messages.map((message) => ({
              role: message.role,
              content: message.content,
              reasoning: message.reasoning,
              createdAt: message.created_at
            }))
          })),
          null,
          2
        )

  try {
    await writeFile(picked.filePath, content, 'utf8')
    return { ok: true, path: picked.filePath, message: null }
  } catch (error) {
    return {
      ok: false,
      path: null,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

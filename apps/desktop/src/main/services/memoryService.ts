import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { shell } from 'electron'
import {
  buildMemoryMessages,
  mergeMemoryEntries,
  parseMemoryCandidates
} from '@mini-coding/agent-core'
import {
  parseMemoryEntries,
  renderMemoryContent,
  type MemoryView,
  type Message
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { completeText, type LlmProvider } from './modelCompletion'

/** 记忆开关存在偏好表里，对所有项目生效 */
const ENABLED_KEY = 'memory.enabled'

/** 注入系统提示的条数上限，超出只取最近的若干条 */
const MAX_INJECTED_ENTRIES = 40

/** 记忆文件放在项目下的 .mini-coding 里，与技能目录同级 */
export function memoryFilePath(projectPath: string): string {
  return join(projectPath, '.mini-coding', 'memory.md')
}

/** 默认开启，只有显式关过才为 false */
export function isMemoryEnabled(): boolean {
  return readPreference<boolean>(ENABLED_KEY) !== false
}

function emptyView(projectPath: string | null, error: string | null): MemoryView {
  return {
    projectPath,
    path: projectPath ? memoryFilePath(projectPath) : null,
    enabled: isMemoryEnabled(),
    content: '',
    entries: [],
    error
  }
}

export async function readMemory(projectPath: string | null): Promise<MemoryView> {
  if (!projectPath) return emptyView(null, '还没有选择项目，记忆按项目存放')

  const path = memoryFilePath(projectPath)

  try {
    const content = await readFile(path, 'utf8')
    return {
      projectPath,
      path,
      enabled: isMemoryEnabled(),
      content,
      entries: parseMemoryEntries(content),
      error: null
    }
  } catch {
    // 文件还不存在属于正常情况，不当成错误
    return { ...emptyView(projectPath, null), content: renderMemoryContent([]) }
  }
}

export async function saveMemory(projectPath: string, content: string): Promise<MemoryView> {
  const path = memoryFilePath(projectPath)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, 'utf8')

  return readMemory(projectPath)
}

export function setMemoryEnabled(enabled: boolean): void {
  writePreference(ENABLED_KEY, enabled)
}

/** 在系统文件管理器里定位记忆文件 */
export function revealMemory(projectPath: string): void {
  shell.showItemInFolder(memoryFilePath(projectPath))
}

/** 供注入系统提示使用：只返回条目，关闭或读取失败时为空 */
export async function readMemoryEntries(projectPath: string | null): Promise<string[]> {
  if (!projectPath || !isMemoryEnabled()) return []

  const view = await readMemory(projectPath)
  return view.entries.slice(-MAX_INJECTED_ENTRIES)
}

export interface MemoryCaptureInput {
  projectPath: string
  provider: LlmProvider
  model: string
  /** 本轮的用户输入 */
  user: string
  /** 本轮助手的最终回答 */
  assistant: string
}

/**
 * 从一轮对话里提炼候选，与已有条目去重后写进记忆文件。
 * 返回真正新增的条目，便于调用方记录。
 */
export async function captureMemory(input: MemoryCaptureInput): Promise<string[]> {
  if (!input.user.trim() && !input.assistant.trim()) return []

  const answer = await completeText(
    input.provider,
    input.model,
    buildMemoryMessages(input.user, input.assistant)
  )

  const candidates = parseMemoryCandidates(answer)
  if (candidates.length === 0) return []

  const current = await readMemory(input.projectPath)
  const merged = mergeMemoryEntries(current.entries, candidates)
  if (merged.added.length === 0) return []

  await saveMemory(input.projectPath, renderMemoryContent(merged.entries))
  return merged.added
}

/**
 * 一轮生成结束后调用：取这一轮最后的用户输入与助手回答交给提炼。
 * 没有项目、记忆被关掉、或这一轮没有可用文本时直接跳过。
 */
export async function captureMemoryFromTurn(input: {
  projectPath: string | null
  provider: LlmProvider
  model: string
  messages: Message[]
}): Promise<string[]> {
  if (!input.projectPath || !isMemoryEnabled()) return []

  const lastUser = [...input.messages].reverse().find((message) => message.role === 'user')
  if (!lastUser?.content.trim()) return []

  const lastAssistant = [...input.messages]
    .reverse()
    .find((message) => message.role === 'assistant' && message.content.trim().length > 0)
  if (!lastAssistant) return []

  return captureMemory({
    projectPath: input.projectPath,
    provider: input.provider,
    model: input.model,
    user: lastUser.content,
    assistant: lastAssistant.content
  })
}

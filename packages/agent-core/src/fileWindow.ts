import { readFile } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { resolveToolPath } from './tools/paths'
import type { SystemPromptFile } from './prompt'

/** 单个文件单次读取的默认行数上限 */
export const DEFAULT_READ_LIMIT = 2000

/** 一轮里最多注入几个引用文件，避免一条消息把上下文顶满 */
export const MAX_REFERENCED_FILES = 5

/** 每个引用文件最多注入的行数：引用是「给个上下文」，不是替代 read_file */
export const REFERENCED_FILE_LIMIT = 200

export interface ReadWindow {
  /** 带行号的正文 */
  text: string
  /** 是否因为超出上限被截断 */
  truncated: boolean
  /** 文件总行数 */
  totalLines: number
}

/**
 * 读取文件的一段，并按「行号: 内容」渲染。
 * read_file 工具与引用文件的注入共用这套规则，模型看到的形状保持一致。
 */
export async function readTextWindow(
  absolutePath: string,
  offset = 1,
  limit = DEFAULT_READ_LIMIT
): Promise<ReadWindow> {
  const raw = await readFile(absolutePath, 'utf8')
  const lines = raw.split(/\r?\n/)

  const start = Math.max(0, offset - 1)
  const slice = lines.slice(start, start + limit)

  return {
    text: slice.map((line, index) => `${start + index + 1}: ${line}`).join('\n'),
    truncated: start + slice.length < lines.length,
    totalLines: lines.length
  }
}

/**
 * 读取本轮 @ 引用的文件，按统一窗口截断。
 * 只认项目内的路径；读不到的跳过——模型还可以用 read_file 自己读。
 */
export async function readReferencedFiles(
  refs: string[],
  workspaceRoot: string | null
): Promise<SystemPromptFile[]> {
  if (!workspaceRoot || refs.length === 0) return []

  const files: SystemPromptFile[] = []
  const seen = new Set<string>()

  for (const raw of refs) {
    if (files.length >= MAX_REFERENCED_FILES) break

    const ref = raw.trim()
    if (!ref || seen.has(ref)) continue
    seen.add(ref)

    try {
      const target = resolveToolPath(ref, workspaceRoot)
      const window = await readTextWindow(target, 1, REFERENCED_FILE_LIMIT)
      const content = window.truncated
        ? `${window.text}\n…（仅注入前 ${REFERENCED_FILE_LIMIT} 行，文件共 ${window.totalLines} 行）`
        : window.text

      files.push({ path: relative(workspaceRoot, target).split(sep).join('/'), content })
    } catch {
      // 路径越界或读不到，都不该让这一轮失败
    }
  }

  return files
}

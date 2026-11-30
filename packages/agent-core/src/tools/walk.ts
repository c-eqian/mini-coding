import type { Dirent } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { IgnoreMatcher } from './gitignore'

/** 仓库内部数据库，任何情况下都不遍历 */
const ALWAYS_SKIPPED_DIRECTORIES = new Set(['.git'])

/** 常见的构建产物与依赖目录；调用方可以要求连它们一起遍历 */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'out',
  'build',
  'coverage',
  '.next',
  '.turbo',
  '.cache',
  '.venv',
  '__pycache__'
])

/** 路径里是否含有固定跳过的目录；末尾的文件名不算 */
export function hasSkippedDirectory(path: string): boolean {
  const segments = path.split('/')

  for (let index = 0; index < segments.length - 1; index += 1) {
    const name = segments[index]
    if (ALWAYS_SKIPPED_DIRECTORIES.has(name) || SKIPPED_DIRECTORIES.has(name)) return true
  }

  return false
}

export interface WalkOptions {
  signal: AbortSignal
  /** 项目 .gitignore 的规则；由宿主注入，缺失时只按固定目录跳过 */
  ignore?: IgnoreMatcher | null
  /** 是否仍跳过固定目录表（node_modules / dist 等），默认跳过 */
  skipFixedDirectories?: boolean
  /** 读不了的目录交给调用方，避免结果看上去「什么都没有」 */
  onUnreadable?: (directory: string) => void
}

/** 读不到的目录直接当作空目录处理 */
async function readEntries(root: string): Promise<Dirent[] | null> {
  try {
    return await readdir(root, { withFileTypes: true })
  } catch {
    return null
  }
}

async function* walkDirectory(
  root: string,
  current: string,
  options: WalkOptions
): AsyncGenerator<string> {
  const entries = await readEntries(current)
  if (!entries) {
    options.onUnreadable?.(current)
    return
  }

  for (const entry of entries) {
    if (options.signal.aborted) return

    const full = join(current, entry.name)

    if (entry.isDirectory()) {
      if (ALWAYS_SKIPPED_DIRECTORIES.has(entry.name)) continue
      if (options.skipFixedDirectories !== false && SKIPPED_DIRECTORIES.has(entry.name)) continue
      // 忽略的目录整棵剪掉：git 也不允许在被排除的目录里重新包含文件
      if (options.ignore?.ignores(full, true)) continue
      yield* walkDirectory(root, full, options)
      continue
    }

    if (entry.isFile()) {
      if (options.ignore?.ignores(full, false)) continue
      yield full
    }
  }
}

/**
 * 逐层遍历目录下的文件，跳过常见的构建产物与依赖目录，以及 .gitignore 忽略的内容。
 * 读不了的目录不中断遍历，但会通过 onUnreadable 交给调用方。
 */
export async function* walkFiles(root: string, options: WalkOptions): AsyncGenerator<string> {
  yield* walkDirectory(root, root, options)
}

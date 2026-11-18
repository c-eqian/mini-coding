import type { Dirent } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** 遍历时直接跳过的目录 */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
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

/** 读不到的目录直接当作空目录处理 */
async function readEntries(root: string): Promise<Dirent[] | null> {
  try {
    return await readdir(root, { withFileTypes: true })
  } catch {
    return null
  }
}

/** 逐层遍历目录下的文件，跳过常见的构建产物与依赖目录 */
export async function* walkFiles(root: string, signal: AbortSignal): AsyncGenerator<string> {
  const entries = await readEntries(root)
  if (!entries) return

  for (const entry of entries) {
    if (signal.aborted) return

    const full = join(root, entry.name)

    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue
      yield* walkFiles(full, signal)
      continue
    }

    if (entry.isFile()) yield full
  }
}

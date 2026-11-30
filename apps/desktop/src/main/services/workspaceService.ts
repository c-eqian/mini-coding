import { execFile } from 'node:child_process'
import { join, relative, sep } from 'node:path'
import {
  hasSkippedDirectory,
  loadIgnoreMatcher,
  walkFiles,
  type IgnoreMatcher
} from '@mini-coding/agent-core'
import type {
  WorkspaceEntry,
  WorkspaceListInput,
  WorkspaceSearchInput
} from '@mini-coding/shared'

/** 索引上限：超大仓库只取前这么多，避免把内存和时间花在极端项目上 */
const MAX_INDEXED_FILES = 20_000
/** 索引有效期；过期后下一次查询惰性重建 */
const INDEX_TTL_MS = 15_000

interface IndexEntry {
  files: string[]
  at: number
}

const indexes = new Map<string, IndexEntry>()

/** 搜索的默认条数 */
const DEFAULT_LIMIT = 20
/** 列目录的默认条数 */
const DEFAULT_LIST_LIMIT = 50

/** git 仓库优先走 ls-files：顺带包含未跟踪但未被忽略的文件，速度也远快于自己遍历 */
function listWithGit(root: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
      { cwd: root, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        // 不是 git 仓库、或没装 git 时交给遍历兜底
        if (error) {
          resolve(null)
          return
        }

        resolve(stdout.split('\0').filter(Boolean))
      }
    )
  })
}

/** 非 git 目录回退为异步遍历，顺带套用 .gitignore 规则 */
async function listWithWalk(root: string, ignore: IgnoreMatcher | null): Promise<string[]> {
  const files: string[] = []

  for await (const file of walkFiles(root, {
    signal: new AbortController().signal,
    ignore
  })) {
    files.push(relative(root, file).split(sep).join('/'))
    if (files.length >= MAX_INDEXED_FILES) break
  }

  return files
}

/** 任一层目录被跳过或命中 .gitignore 时，整条路径都不进索引 */
function isIgnoredPath(root: string, path: string, ignore: IgnoreMatcher | null): boolean {
  if (hasSkippedDirectory(path)) return true
  if (!ignore) return false

  const segments = path.split('/')
  let current = ''

  for (let index = 0; index < segments.length; index += 1) {
    current = current ? `${current}/${segments[index]}` : segments[index]
    const isFile = index === segments.length - 1
    if (ignore.ignores(join(root, current), !isFile)) return true
  }

  return false
}

/** 取（必要时重建）项目文件索引；只存路径，不读内容 */
export async function listWorkspaceFiles(projectPath: string): Promise<string[]> {
  const cached = indexes.get(projectPath)
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.files

  // git 的 --exclude-standard 只管未跟踪文件，这里再按 .gitignore 过滤一遍，
  // 保证 git 仓库和非 git 目录看到的是同一份清单。
  const ignore = await loadIgnoreMatcher(projectPath)
  const listed = (await listWithGit(projectPath)) ?? (await listWithWalk(projectPath, ignore))
  const files = listed
    .filter((path) => !isIgnoredPath(projectPath, path, ignore))
    .slice(0, MAX_INDEXED_FILES)

  indexes.set(projectPath, { files, at: Date.now() })
  return files
}

/** 文件增删后主动失效，下一次查询重建 */
export function invalidateWorkspaceIndex(projectPath: string | null): void {
  if (projectPath) indexes.delete(projectPath)
}

/** 把相对路径转成条目；目录路径需要以 / 结尾 */
function toEntry(path: string, type: 'file' | 'dir'): WorkspaceEntry {
  const clean = type === 'dir' ? path.replace(/\/$/, '') : path
  const slash = clean.lastIndexOf('/')

  return {
    path,
    name: clean.slice(slash + 1),
    directory: slash === -1 ? '' : clean.slice(0, slash),
    type
  }
}

/** 从文件路径里收集所有目录前缀 */
function collectDirectories(files: string[]): string[] {
  const dirs = new Set<string>()

  for (const file of files) {
    let slash = file.indexOf('/')
    while (slash !== -1) {
      dirs.add(file.slice(0, slash + 1))
      slash = file.indexOf('/', slash + 1)
    }
  }

  return [...dirs]
}

/** 列出某个目录的直接子项；dir 为空表示根目录 */
function entriesInDirectory(
  files: string[],
  dir: string,
  filter: string,
  limit: number
): WorkspaceEntry[] {
  const prefix = dir && !dir.endsWith('/') ? `${dir}/` : dir
  const needle = filter.trim().toLowerCase()
  const entries = new Map<string, WorkspaceEntry>()

  for (const file of files) {
    if (!file.startsWith(prefix)) continue

    const rest = file.slice(prefix.length)
    if (!rest) continue

    const slash = rest.indexOf('/')
    const entry =
      slash === -1
        ? toEntry(file, 'file')
        : toEntry(prefix + rest.slice(0, slash + 1), 'dir')

    if (entries.has(entry.path)) continue
    if (needle && !entry.name.toLowerCase().includes(needle)) continue
    entries.set(entry.path, entry)
  }

  return [...entries.values()]
    .sort((left, right) =>
      left.type === right.type
        ? left.name.localeCompare(right.name)
        : left.type === 'dir'
          ? -1
          : 1
    )
    .slice(0, limit)
}

/** 列出指定目录的直接子项，供 @ 面板逐层浏览 */
export async function listWorkspaceEntries(input: WorkspaceListInput): Promise<WorkspaceEntry[]> {
  const files = await listWorkspaceFiles(input.projectPath)
  return entriesInDirectory(
    files,
    input.dir,
    input.query ?? '',
    input.limit ?? DEFAULT_LIST_LIMIT
  )
}

/**
 * 子序列打分：query 的字符按顺序出现即可，连续命中与开头命中加分。
 * 与常见文件选择器的手感一致，也比正则便宜。
 */
function subsequenceScore(target: string, query: string): number | null {
  let score = 0
  let cursor = 0
  let previous = -2

  for (const char of query) {
    const found = target.indexOf(char, cursor)
    if (found === -1) return null

    if (found === previous + 1) score += 6
    if (found === 0) score += 8
    score += 2

    previous = found
    cursor = found + 1
  }

  return score
}

/** 按名字模糊搜索文件和目录，只回前 limit 条 */
export async function searchWorkspaceEntries(
  input: WorkspaceSearchInput
): Promise<WorkspaceEntry[]> {
  const limit = input.limit ?? DEFAULT_LIMIT
  const query = input.query.trim().toLowerCase()
  const files = await listWorkspaceFiles(input.projectPath)

  if (!query) return entriesInDirectory(files, '', '', limit)

  const scored: Array<{ entry: WorkspaceEntry; score: number }> = []

  const consider = (path: string, type: 'file' | 'dir'): void => {
    const entry = toEntry(path, type)
    const nameScore = subsequenceScore(entry.name.toLowerCase(), query)
    const pathScore = subsequenceScore(entry.path.toLowerCase(), query)
    if (nameScore === null && pathScore === null) return

    // 文件名命中权重更高；同分时短路径优先，目录略微靠前便于进入
    const base =
      (nameScore === null ? 0 : nameScore + 40) + (pathScore ?? 0) - entry.path.length / 100
    scored.push({ entry, score: base + (type === 'dir' ? 10 : 0) })
  }

  for (const dir of collectDirectories(files)) consider(dir, 'dir')
  for (const file of files) consider(file, 'file')

  scored.sort((left, right) => right.score - left.score || left.entry.path.length - right.entry.path.length)

  return scored.slice(0, limit).map((item) => item.entry)
}

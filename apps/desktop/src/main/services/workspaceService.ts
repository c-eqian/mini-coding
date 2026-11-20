import { execFile } from 'node:child_process'
import { basename, relative, sep } from 'node:path'
import { loadIgnoreMatcher, walkFiles } from '@mini-coding/agent-core'
import type { WorkspaceFile, WorkspaceSearchInput } from '@mini-coding/shared'

/** 索引上限：超大仓库只取前这么多，避免把内存和时间花在极端项目上 */
const MAX_INDEXED_FILES = 20_000
/** 索引有效期；过期后下一次查询惰性重建 */
const INDEX_TTL_MS = 15_000

interface IndexEntry {
  files: string[]
  at: number
}

const indexes = new Map<string, IndexEntry>()

/** 给渲染进程的默认条数；搜索在主进程完成，不整份回传 */
const DEFAULT_LIMIT = 20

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
async function listWithWalk(root: string): Promise<string[]> {
  const ignore = await loadIgnoreMatcher(root)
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

/** 取（必要时重建）项目文件索引；只存路径，不读内容 */
export async function listWorkspaceFiles(projectPath: string): Promise<string[]> {
  const cached = indexes.get(projectPath)
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.files

  const listed = (await listWithGit(projectPath)) ?? (await listWithWalk(projectPath))
  const files = listed.slice(0, MAX_INDEXED_FILES)
  indexes.set(projectPath, { files, at: Date.now() })
  return files
}

/** 文件增删后主动失效，下一次查询重建 */
export function invalidateWorkspaceIndex(projectPath: string | null): void {
  if (projectPath) indexes.delete(projectPath)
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

/** 按文件名模糊搜索工作区文件，只回前 limit 条 */
export async function searchWorkspaceFiles(input: WorkspaceSearchInput): Promise<WorkspaceFile[]> {
  const limit = input.limit ?? DEFAULT_LIMIT
  const query = input.query.trim().toLowerCase()
  const files = await listWorkspaceFiles(input.projectPath)

  const scored: Array<{ path: string; score: number }> = []

  for (const path of files) {
    if (!query) {
      scored.push({ path, score: 0 })
      continue
    }

    const nameScore = subsequenceScore(basename(path).toLowerCase(), query)
    const pathScore = subsequenceScore(path.toLowerCase(), query)
    if (nameScore === null && pathScore === null) continue

    // 文件名命中权重更高，路径命中作为补充；同分时短路径优先
    const score = (nameScore === null ? 0 : nameScore + 40) + (pathScore ?? 0) - path.length / 100
    scored.push({ path, score })
  }

  scored.sort((left, right) => right.score - left.score || left.path.length - right.path.length)

  return scored.slice(0, limit).map((item) => ({
    path: item.path,
    name: basename(item.path),
    directory: item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : ''
  }))
}

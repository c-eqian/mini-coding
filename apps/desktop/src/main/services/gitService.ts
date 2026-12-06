import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type { GitDiff, GitFileStatus, GitRepositoryState, GitSyncResult } from '@mini-coding/shared'

const run = promisify(execFile)

/** 本地命令的超时；网络操作另外放宽，避免网慢时被误杀 */
const LOCAL_TIMEOUT_MS = 20_000
const NETWORK_TIMEOUT_MS = 60_000
const MAX_BUFFER = 8 * 1024 * 1024
/** 单个文件的差异上限，超出只展示开头 */
const MAX_DIFF_BYTES = 200 * 1024

interface GitOutput {
  stdout: string
  stderr: string
}

/**
 * 把 git 的报错翻成一句能看懂的话。
 * 桌面端没有终端可以交互，所以凭据类失败必须给出明确指向。
 * 注意 git 有些不成功的情况会把说明写在 stdout 上，比如没有内容可提交。
 */
function friendlyGitError(error: unknown): string {
  const stderr = (error as { stderr?: string }).stderr?.trim() ?? ''
  const stdout = (error as { stdout?: string }).stdout?.trim() ?? ''
  const message = error instanceof Error ? error.message : String(error)
  const text = `${stderr}\n${stdout}\n${message}`

  if ((error as { code?: string }).code === 'ENOENT') {
    return '没有找到 git 命令，请先安装 git 并确保它在 PATH 中'
  }
  if ((error as { killed?: boolean }).killed) return 'git 命令执行超时，请稍后重试'
  if (/not a git repository/i.test(text)) return '这个目录不是 git 仓库'
  if (/no upstream branch|has no upstream/i.test(text)) {
    return '当前分支还没有关联远端分支，先推送一次建立关联'
  }
  if (
    /authentication failed|could not read username|could not read password|terminal prompts disabled|permission denied \(publickey\)/i.test(
      text
    )
  ) {
    return '没有可用的远端凭据，请先在系统里配置好再重试'
  }
  if (/unable to auto-detect email|please tell me who you are/i.test(text)) {
    return 'git 还没有配置提交者信息，请先设置 user.name 与 user.email'
  }
  if (/conflict/i.test(text)) return '存在未解决的冲突，需要先手工处理'
  if (/nothing (?:added )?to commit|no changes added to commit/i.test(text)) {
    return '没有已暂存的改动'
  }

  // git 把这类说明写在 stdout 上，取第一条有意义的内容，跳过状态栏式的行
  const firstLine = (stderr || stdout || message)
    .split('\n')
    .map((line) => line.trim())
    .find(
      (line) =>
        line.length > 0 &&
        !/^(On branch|Untracked files|Changes |no changes added|nothing |\(\w)/i.test(line)
    )

  return (firstLine ?? '未知错误').replace(/^error:\s*/i, '').trim()
}

async function git(cwd: string, args: string[], timeoutMs = LOCAL_TIMEOUT_MS): Promise<GitOutput> {
  try {
    const { stdout, stderr } = await run('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: MAX_BUFFER,
      windowsHide: true,
      env: {
        ...process.env,
        // 没有终端可以输入账号密码，让它直接失败而不是挂住
        GIT_TERMINAL_PROMPT: '0',
        GIT_PAGER: 'cat',
        GIT_OPTIONAL_LOCKS: '0'
      }
    })

    return { stdout, stderr }
  } catch (error) {
    throw new Error(friendlyGitError(error))
  }
}

function emptyState(error: string | null): GitRepositoryState {
  return {
    isRepo: false,
    root: null,
    branch: null,
    upstream: null,
    ahead: 0,
    behind: 0,
    staged: [],
    unstaged: [],
    error
  }
}

/** 解析 `git status --porcelain=v2 --branch -z` 的输出 */
function parseStatus(raw: string, root: string): GitRepositoryState {
  const staged: GitFileStatus[] = []
  const unstaged: GitFileStatus[] = []

  let branch: string | null = null
  let upstream: string | null = null
  let ahead = 0
  let behind = 0

  const records = raw.split('\0')

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]
    if (!record) continue

    if (record.startsWith('# branch.head ')) {
      const value = record.slice('# branch.head '.length).trim()
      branch = value === '(detached)' ? '(游离 HEAD)' : value
      continue
    }
    if (record.startsWith('# branch.upstream ')) {
      upstream = record.slice('# branch.upstream '.length).trim()
      continue
    }
    if (record.startsWith('# branch.ab ')) {
      const [aheadText, behindText] = record.slice('# branch.ab '.length).trim().split(' ')
      ahead = Number.parseInt(aheadText ?? '', 10) || 0
      behind = Math.abs(Number.parseInt(behindText ?? '', 10)) || 0
      continue
    }
    if (record.startsWith('#')) continue

    // 未跟踪文件：只出现在工作区列表里
    if (record.startsWith('? ')) {
      unstaged.push({
        path: record.slice(2),
        indexStatus: '?',
        worktreeStatus: '?',
        originalPath: null
      })
      continue
    }
    if (record.startsWith('! ')) continue

    // `1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>`
    // `2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <X><score> <path>`，重命名比普通记录多一段得分
    if (record.startsWith('1 ') || record.startsWith('2 ')) {
      const renamed = record.startsWith('2 ')
      const fields = record.split(' ')
      const codes = fields[1] ?? '..'
      const indexStatus = codes[0] ?? '.'
      const worktreeStatus = codes[1] ?? '.'

      // 固定字段之后的都算路径（路径里可能有空格）
      const path = fields.slice(renamed ? 9 : 8).join(' ')

      let originalPath: string | null = null
      if (renamed) {
        index += 1
        originalPath = records[index] ?? null
      }

      const entry: GitFileStatus = { path, indexStatus, worktreeStatus, originalPath }

      // porcelain v2 用 '.' 表示该侧没有改动
      if (indexStatus !== '.') staged.push(entry)
      if (worktreeStatus !== '.') unstaged.push(entry)
    }
  }

  return { isRepo: true, root, branch, upstream, ahead, behind, staged, unstaged, error: null }
}

/** 读取仓库概况；不是仓库时返回带说明的空状态而不是抛错 */
export async function getGitStatus(projectPath: string): Promise<GitRepositoryState> {
  try {
    const inside = await git(projectPath, ['rev-parse', '--is-inside-work-tree'])
    if (inside.stdout.trim() !== 'true') return emptyState('这个目录不是 git 仓库')

    const root = (await git(projectPath, ['rev-parse', '--show-toplevel'])).stdout.trim()
    const { stdout } = await git(root, [
      'status',
      '--porcelain=v2',
      '--branch',
      '-z',
      '--untracked-files=all'
    ])

    return parseStatus(stdout, root || projectPath)
  } catch (error) {
    return emptyState(error instanceof Error ? error.message : String(error))
  }
}

/** 需要写操作时先确认目录在仓库里，并统一拿到仓库根 */
async function requireRoot(projectPath: string): Promise<string> {
  const inside = await git(projectPath, ['rev-parse', '--is-inside-work-tree']).catch(() => null)
  if (!inside || inside.stdout.trim() !== 'true') throw new Error('这个目录不是 git 仓库')

  return (await git(projectPath, ['rev-parse', '--show-toplevel'])).stdout.trim() || projectPath
}

/** 把选中的文件加入暂存区 */
export async function stageFiles(projectPath: string, paths: string[]): Promise<GitRepositoryState> {
  const root = await requireRoot(projectPath)
  await git(root, ['add', '--', ...paths])
  return getGitStatus(root)
}

/** 取消暂存；还没有首次提交时改用 rm --cached */
export async function unstageFiles(
  projectPath: string,
  paths: string[]
): Promise<GitRepositoryState> {
  const root = await requireRoot(projectPath)

  const hasHead = await git(root, ['rev-parse', '--verify', 'HEAD'])
    .then(() => true)
    .catch(() => false)

  await git(root, hasHead ? ['reset', 'HEAD', '--', ...paths] : ['rm', '--cached', '-r', '--', ...paths])

  return getGitStatus(root)
}

/**
 * 丢弃指定文件的改动。
 * 未跟踪的文件直接清掉，已跟踪的用索引内容覆盖工作区。
 */
export async function discardChanges(
  projectPath: string,
  paths: string[]
): Promise<GitRepositoryState> {
  const root = await requireRoot(projectPath)
  const state = await getGitStatus(root)

  const untracked = new Set(
    state.unstaged.filter((file) => file.worktreeStatus === '?').map((file) => file.path)
  )

  const toClean = paths.filter((path) => untracked.has(path))
  const toRestore = paths.filter((path) => !untracked.has(path))

  if (toRestore.length > 0) await git(root, ['checkout', '--', ...toRestore])
  if (toClean.length > 0) await git(root, ['clean', '-f', '--', ...toClean])

  return getGitStatus(root)
}

function truncateDiff(text: string): { text: string; truncated: boolean } {
  if (Buffer.byteLength(text, 'utf8') <= MAX_DIFF_BYTES) return { text, truncated: false }

  return { text: text.slice(0, MAX_DIFF_BYTES), truncated: true }
}

/** 取一个文件的差异；未跟踪文件给出全文，按新增展示 */
export async function getFileDiff(input: {
  projectPath: string
  path: string
  staged: boolean
  mode?: 'worktree' | 'staged' | 'head'
  sourceRoot?: string
}): Promise<GitDiff> {
  try {
    const root = await requireRoot(input.projectPath)
    // 会话里的路径相对项目目录，Git 面板的路径相对仓库根；统一换算成仓库内路径
    const repoPath = input.sourceRoot
      ? relative(root, resolve(input.sourceRoot, input.path)).split(sep).join('/')
      : input.path
    const absolute = input.sourceRoot
      ? resolve(input.sourceRoot, input.path)
      : isAbsolute(input.path)
        ? input.path
        : resolve(root, input.path)

    const state = await getGitStatus(root)
    const file =
      state.staged.find((item) => item.path === repoPath) ??
      state.unstaged.find((item) => item.path === repoPath)

    const untracked = file?.worktreeStatus === '?'
    const stagedMode = input.mode ? input.mode === 'staged' : input.staged

    if (untracked && !stagedMode) {
      const info = await stat(absolute)

      if (info.size > MAX_DIFF_BYTES) {
        return {
          path: input.path,
          text: '',
          kind: 'empty',
          truncated: false,
          note: '文件较大，暂不展示全文',
          error: null
        }
      }

      const content = await readFile(absolute, 'utf8')
      return {
        path: input.path,
        text: content,
        kind: 'file',
        truncated: false,
        note: '新文件',
        error: null
      }
    }

    const { stdout } = await git(root, [
      'diff',
      '--no-color',
      ...(input.mode === 'head' ? ['HEAD'] : stagedMode ? ['--cached'] : []),
      '--',
      repoPath
    ])

    if (!stdout.trim()) {
      return {
        path: input.path,
        text: '',
        kind: 'empty',
        truncated: false,
        note: '这个文件没有可展示的差异',
        error: null
      }
    }

    if (/^Binary files /m.test(stdout)) {
      return {
        path: input.path,
        text: '',
        kind: 'empty',
        truncated: false,
        note: '二进制文件，无法展示文本差异',
        error: null
      }
    }

    const { text, truncated } = truncateDiff(stdout)
    return { path: input.path, text, kind: 'diff', truncated, note: null, error: null }
  } catch (error) {
    return {
      path: input.path,
      text: '',
      kind: 'empty',
      truncated: false,
      note: null,
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

/** 提交已暂存的改动 */
export async function commitChanges(input: {
  projectPath: string
  message: string
}): Promise<{ ok: boolean; message: string; state: GitRepositoryState }> {
  try {
    const root = await requireRoot(input.projectPath)
    const { stdout } = await git(root, ['commit', '-m', input.message])

    return {
      ok: true,
      message: stdout.split('\n').find((line) => line.trim())?.trim() ?? '已提交',
      state: await getGitStatus(root)
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      state: await getGitStatus(input.projectPath)
    }
  }
}

/** 拉取或推送；失败时把原因原样带回去 */
export async function syncRepository(input: {
  projectPath: string
  action: 'pull' | 'push'
}): Promise<GitSyncResult> {
  try {
    const root = await requireRoot(input.projectPath)
    // 只允许快进合并：没有终端可以处理合并提交的编辑器
    const args =
      input.action === 'pull' ? ['pull', '--ff-only'] : ['push']

    const { stdout, stderr } = await git(root, args, NETWORK_TIMEOUT_MS)
    const summary = (stdout.trim() || stderr.trim()).split('\n').slice(-1)[0] ?? ''

    return {
      ok: true,
      message: summary || (input.action === 'pull' ? '已是最新' : '已推送')
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

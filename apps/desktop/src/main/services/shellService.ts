import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import type {
  ShellInfo,
  ShellReadResult,
  ShellRunner,
  ShellStartResult
} from '@mini-coding/agent-core'

/** 单个进程最多保留的输出量：积压再多也只留尾部 */
const MAX_BUFFER_CHARS = 200_000
/** 启动后先等一小会儿，把开头几行输出一起带回去 */
const START_GRACE_MS = 1200

interface ShellEntry {
  id: string
  command: string
  cwd: string
  child: ChildProcessWithoutNullStreams
  buffer: string
  /** 从进程启动到现在累计输出过多少字符，含已被丢弃的部分 */
  totalChars: number
  /** 上次读到哪；read 之后向后推进 */
  readCursor: number
  running: boolean
  exitCode: number | null
  startedAt: number
}

interface SessionShells {
  /** 本会话记住的工作目录，供后续命令复用 */
  cwd: string | null
  shells: Map<string, ShellEntry>
}

const sessions = new Map<string, SessionShells>()

function stateFor(sessionId: string): SessionShells {
  const existing = sessions.get(sessionId)
  if (existing) return existing

  const created: SessionShells = { cwd: null, shells: new Map() }
  sessions.set(sessionId, created)
  return created
}

function toInfo(entry: ShellEntry): ShellInfo {
  return {
    shellId: entry.id,
    pid: entry.child.pid ?? -1,
    command: entry.command,
    cwd: entry.cwd,
    running: entry.running,
    exitCode: entry.exitCode,
    startedAt: entry.startedAt
  }
}

function append(entry: ShellEntry, chunk: string): void {
  entry.buffer += chunk
  entry.totalChars += chunk.length

  if (entry.buffer.length > MAX_BUFFER_CHARS) {
    entry.buffer = entry.buffer.slice(entry.buffer.length - MAX_BUFFER_CHARS)
  }
}

function readFrom(entry: ShellEntry, fromOffset?: number): ShellReadResult {
  const dropped = entry.totalChars - entry.buffer.length
  const wanted = fromOffset ?? entry.readCursor
  // 起点落在被丢弃的区间里时，从现有内容的开头接着读
  const start = Math.max(wanted, dropped)
  const text = entry.buffer.slice(start - dropped)

  entry.readCursor = entry.totalChars

  return {
    text,
    offset: entry.totalChars,
    running: entry.running,
    exitCode: entry.exitCode,
    droppedChars: Math.max(0, start - wanted)
  }
}

/** 结束整棵进程树：开发服务器这类命令会派生子进程，只杀父进程会留下孤儿 */
function killTree(entry: ShellEntry): void {
  const pid = entry.child.pid
  if (!entry.running || pid === undefined) return

  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    return
  }

  try {
    // 非 Windows 上以独立进程组启动，负号即整组
    process.kill(-pid, 'SIGTERM')
  } catch {
    entry.child.kill('SIGTERM')
  }
}

function findShell(sessionId: string, shellId: string): ShellEntry {
  const entry = sessions.get(sessionId)?.shells.get(shellId)
  if (!entry) throw new Error(`没有找到常驻进程 ${shellId}`)
  return entry
}

/** 每启动一个进程就等一小会儿，让开头的报错能一起回给模型 */
function waitForStart(entry: ShellEntry): Promise<void> {
  return new Promise((resolveStart) => {
    if (!entry.running) {
      resolveStart()
      return
    }

    const timer = setTimeout(resolveStart, START_GRACE_MS)
    entry.child.once('exit', () => {
      clearTimeout(timer)
      resolveStart()
    })
  })
}

export function createShellRunner(sessionId: string, workspaceRoot: string | null): ShellRunner {
  const state = stateFor(sessionId)
  let counter = state.shells.size

  function rememberCwd(cwd: string): string {
    state.cwd = cwd
    return cwd
  }

  return {
    async start({ command, cwd }): Promise<ShellStartResult> {
      const base = state.cwd ?? workspaceRoot ?? process.cwd()
      const workingDirectory = cwd ? resolve(base, cwd) : base

      if (!existsSync(workingDirectory)) {
        throw new Error(`工作目录不存在：${workingDirectory}`)
      }

      counter += 1
      const entry: ShellEntry = {
        id: `shell_${counter}`,
        command,
        cwd: rememberCwd(workingDirectory),
        child: spawn(command, {
          cwd: workingDirectory,
          shell: true,
          windowsHide: true,
          // 独立进程组，结束的时候能连子进程一起收掉
          detached: process.platform !== 'win32'
        }) as ChildProcessWithoutNullStreams,
        buffer: '',
        totalChars: 0,
        readCursor: 0,
        running: true,
        exitCode: null,
        startedAt: Date.now()
      }

      entry.child.stdout.setEncoding('utf8')
      entry.child.stderr.setEncoding('utf8')
      entry.child.stdout.on('data', (chunk: string) => append(entry, chunk))
      entry.child.stderr.on('data', (chunk: string) => append(entry, chunk))
      entry.child.on('error', (error) => append(entry, `\n[启动失败] ${error.message}\n`))
      entry.child.on('exit', (code) => {
        entry.running = false
        entry.exitCode = code ?? 0
      })

      state.shells.set(entry.id, entry)
      await waitForStart(entry)

      // 启动输出已经随返回值交出去了，读取位置要跟着推进，否则第一次读会重复
      entry.readCursor = entry.totalChars

      return {
        shellId: entry.id,
        pid: entry.child.pid ?? -1,
        output: entry.buffer,
        offset: entry.totalChars,
        running: entry.running,
        exitCode: entry.exitCode,
        cwd: entry.cwd
      }
    },

    write(shellId, input) {
      const entry = findShell(sessionId, shellId)
      if (!entry.running) throw new Error(`${shellId} 已经结束，无法写入`)

      entry.child.stdin.write(input)
      return toInfo(entry)
    },

    read(shellId, fromOffset) {
      return readFrom(findShell(sessionId, shellId), fromOffset)
    },

    async kill(shellId) {
      const entry = findShell(sessionId, shellId)
      if (!entry.running) return toInfo(entry)

      const exited = new Promise<void>((resolveExit) => entry.child.once('exit', () => resolveExit()))
      killTree(entry)

      // 等它真的退出再回话，否则会报出「已结束」而状态还是运行中
      await Promise.race([exited, new Promise((resolveWait) => setTimeout(resolveWait, 3000))])
      return toInfo(entry)
    },

    list() {
      return [...state.shells.values()].map(toInfo)
    },

    setCwd(path) {
      const base = state.cwd ?? workspaceRoot ?? process.cwd()
      const next = isAbsolute(path) ? path : resolve(base, path)

      if (!existsSync(next)) throw new Error(`目录不存在：${next}`)
      return rememberCwd(next)
    },

    resolveCwd(fallback) {
      return state.cwd ?? fallback
    }
  }
}

/** 会话被删除时收掉它的常驻进程，并清掉记住的工作目录 */
export function killShellsForSession(sessionId: string): void {
  const state = sessions.get(sessionId)
  if (!state) return

  for (const entry of state.shells.values()) killTree(entry)
  sessions.delete(sessionId)
}

/** 应用退出时统一收尾，避免留下孤儿进程 */
export function killAllShells(): void {
  for (const sessionId of [...sessions.keys()]) killShellsForSession(sessionId)
}

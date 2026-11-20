/** 一次读取的结果 */
export interface ShellReadResult {
  /** 这次读到的内容 */
  text: string
  /** 下次接着读的位置 */
  offset: number
  running: boolean
  exitCode: number | null
  /** 因为积压太多被丢掉的字符数，非零时要告诉模型前面的输出已经不完整 */
  droppedChars: number
}

export interface ShellStartResult {
  shellId: string
  pid: number
  /** 启动后短暂窗口内的输出，便于模型立刻判断有没有报错 */
  output: string
  offset: number
  running: boolean
  exitCode: number | null
  cwd: string
}

export interface ShellInfo {
  shellId: string
  pid: number
  command: string
  cwd: string
  running: boolean
  exitCode: number | null
  startedAt: number
}

/**
 * 宿主注入的常驻进程能力。
 * 放在 context 里而不是 agent-core 自己实现：进程的启动、回收与退出清理都是宿主的事。
 */
export interface ShellRunner {
  start(options: { command: string; cwd?: string | null }): Promise<ShellStartResult>
  write(shellId: string, input: string): ShellInfo
  read(shellId: string, fromOffset?: number): ShellReadResult
  kill(shellId: string): Promise<ShellInfo>
  list(): ShellInfo[]
  /** 记住这个会话的工作目录，供后续命令复用；返回规范化后的绝对路径 */
  setCwd(path: string): string
  /** 当前会话记住的工作目录；没有就返回 fallback */
  resolveCwd(fallback: string | null): string | null
}

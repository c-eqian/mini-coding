import { spawn } from 'node:child_process'
import { z } from 'zod'
import { commandGrantScope } from '../grant'
import { defineTool } from '../types'

const DEFAULT_TIMEOUT_MS = 120_000
const MAX_OUTPUT_CHARS = 20_000

/** 输出过长时保留首尾，中间省略 */
function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text
  const head = text.slice(0, MAX_OUTPUT_CHARS / 2)
  const tail = text.slice(-MAX_OUTPUT_CHARS / 2)
  return `${head}\n…（输出过长已省略 ${text.length - MAX_OUTPUT_CHARS} 字符）\n${tail}`
}

export const runCommandTool = defineTool({
  name: 'run_command',
  description:
    '在项目里执行一条 shell 命令并返回输出。适合安装依赖、跑测试、构建、查看 git 状态等。',
  risk: 'execute',
  parameters: z.object({
    command: z.string().describe('要执行的命令'),
    cwd: z.string().optional().describe('执行目录，默认工作目录根'),
    timeout_ms: z.number().int().positive().optional().describe('超时毫秒数，默认 120000')
  }),
  summarize: (args) => `执行命令「${args.command}」`,
  grantScope: (args) => commandGrantScope(args.command),
  execute(args, context) {
    // 复用本会话记住的工作目录，让 shell_start 里的 cd 对后续命令也生效
    const cwd =
      args.cwd ??
      context.shell?.resolveCwd(context.workspaceRoot) ??
      context.workspaceRoot ??
      process.cwd()
    const timeoutMs = args.timeout_ms ?? DEFAULT_TIMEOUT_MS

    return new Promise<string>((resolve, reject) => {
      const child = spawn(args.command, {
        cwd,
        shell: true,
        signal: context.signal,
        windowsHide: true
      })

      let stdout = ''
      let stderr = ''

      const timer = setTimeout(() => {
        child.kill()
        reject(new Error(`命令超时（${timeoutMs}ms）：${args.command}`))
      }, timeoutMs)

      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8')
      })

      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })

      child.on('close', (code) => {
        clearTimeout(timer)

        const parts = [`退出码：${code ?? 'unknown'}`]
        if (stdout.trim()) parts.push(`标准输出：\n${truncateOutput(stdout.trim())}`)
        if (stderr.trim()) parts.push(`标准错误：\n${truncateOutput(stderr.trim())}`)

        resolve(parts.join('\n\n'))
      })
    })
  }
})

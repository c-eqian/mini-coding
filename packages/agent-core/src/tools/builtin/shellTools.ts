import { z } from 'zod'
import { commandGrantScope } from '../grant'
import { defineTool } from '../types'
import type { ShellRunner } from '../shell'

const NO_SHELL = '当前环境不支持常驻进程，请改用 run_command 一次执行。'

/** 取常驻进程能力，缺失时直接给出可读的错误 */
function requireShell(
  context: { shell?: ShellRunner | null }
): { ok: true; shell: ShellRunner } | { ok: false; message: string } {
  return context.shell ? { ok: true, shell: context.shell } : { ok: false, message: NO_SHELL }
}

function describeRunning(running: boolean, exitCode: number | null): string {
  if (running) return '仍在运行'
  return exitCode === null ? '已结束' : `已结束（退出码 ${exitCode}）`
}

export const shellStartTool = defineTool({
  name: 'shell_start',
  description:
    '启动一个常驻进程（开发服务器、监听任务、需要持续输入的命令）。返回它的编号与启动后的输出，之后用 shell_read 继续读、shell_write 输入、shell_kill 结束。命令写成 `cd <目录>` 时只切换本会话的工作目录，不起进程。',
  risk: 'execute',
  parameters: z.object({
    command: z.string().describe('要执行的命令'),
    cwd: z.string().optional().describe('执行目录，默认本会话记住的目录')
  }),
  summarize: (args) => `启动常驻进程「${args.command}」`,
  grantScope: (args) => commandGrantScope(args.command),
  async execute(args, context) {
    const found = requireShell(context)
    if (!found.ok) return found.message

    // 只切换目录的命令不真的起进程，改的是本会话记住的工作目录
    const cdOnly = /^cd\s+(.+)$/i.exec(args.command.trim())
    if (cdOnly) {
      try {
        const next = found.shell.setCwd(cdOnly[1].replace(/^["']|["']$/g, ''))
        return `已把本会话的工作目录切换到 ${next}`
      } catch (error) {
        return `切换目录失败：${error instanceof Error ? error.message : String(error)}`
      }
    }

    const started = await found.shell.start({ command: args.command, cwd: args.cwd ?? null })
    const head = `${started.running ? '已启动' : '已结束'}：${started.shellId}（pid ${started.pid}），工作目录 ${started.cwd}`

    return [
      head,
      started.output.trim() ? `启动输出：\n${started.output.trimEnd()}` : '（暂时没有输出）',
      started.running
        ? `进程仍在运行，用 shell_read("${started.shellId}") 继续读输出，用 shell_kill("${started.shellId}") 结束。`
        : `进程已经退出，退出码 ${started.exitCode}。`
    ].join('\n\n')
  }
})

export const shellReadTool = defineTool({
  name: 'shell_read',
  description: '读取常驻进程从上次读取之后的新输出；不传 from_offset 就接着上次的位置读。',
  risk: 'read',
  parameters: z.object({
    shell_id: z.string().describe('shell_start 返回的编号'),
    from_offset: z.number().int().nonnegative().optional().describe('要重读的位置，默认接着上次')
  }),
  summarize: (args) => `读取常驻进程 ${args.shell_id} 的输出`,
  async execute(args, context) {
    const found = requireShell(context)
    if (!found.ok) return found.message

    try {
      const result = found.shell.read(args.shell_id, args.from_offset)
      const parts = [describeRunning(result.running, result.exitCode)]

      if (result.droppedChars > 0) {
        parts.push(`（输出积压过多，前面 ${result.droppedChars} 个字符已被丢弃）`)
      }

      parts.push(result.text.trimEnd() ? result.text.trimEnd() : '（没有新输出）')
      parts.push(`下次从这里继续读：${result.offset}`)

      return parts.join('\n')
    } catch (error) {
      return `读取失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const shellWriteTool = defineTool({
  name: 'shell_write',
  description: '往常驻进程的标准输入写内容，用于回答提示或发送后续命令；结尾会自动补换行。',
  risk: 'execute',
  parameters: z.object({
    shell_id: z.string().describe('shell_start 返回的编号'),
    input: z.string().describe('要写入的内容')
  }),
  summarize: (args) => `向常驻进程 ${args.shell_id} 写入输入`,
  async execute(args, context) {
    const found = requireShell(context)
    if (!found.ok) return found.message

    try {
      const info = found.shell.write(args.shell_id, args.input.endsWith('\n') ? args.input : `${args.input}\n`)
      return `已写入 ${info.shellId}（${describeRunning(info.running, info.exitCode)}）`
    } catch (error) {
      return `写入失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const shellKillTool = defineTool({
  name: 'shell_kill',
  description: '结束某个常驻进程；连同它启动的子进程一起结束。',
  risk: 'execute',
  parameters: z.object({
    shell_id: z.string().describe('shell_start 返回的编号')
  }),
  summarize: (args) => `结束常驻进程 ${args.shell_id}`,
  async execute(args, context) {
    const found = requireShell(context)
    if (!found.ok) return found.message

    try {
      const info = await found.shell.kill(args.shell_id)

      return info.running
        ? `已请求结束 ${info.shellId}，但它仍在运行，可以稍后再看一次。`
        : `已结束 ${info.shellId}（退出码 ${info.exitCode ?? 0}）`
    } catch (error) {
      return `结束失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const shellListTool = defineTool({
  name: 'shell_list',
  description: '列出本会话启动过的常驻进程与它们的运行状态。',
  risk: 'read',
  parameters: z.object({}),
  summarize: () => '查看本会话的常驻进程',
  async execute(_args, context) {
    const found = requireShell(context)
    if (!found.ok) return found.message

    const shells = found.shell.list()
    if (shells.length === 0) return '本会话没有启动过常驻进程。'

    return shells
      .map(
        (shell) =>
          `${shell.shellId} · ${describeRunning(shell.running, shell.exitCode)} · ${shell.command} · ${shell.cwd}`
      )
      .join('\n')
  }
})

export const SHELL_TOOLS = [
  shellStartTool,
  shellReadTool,
  shellWriteTool,
  shellKillTool,
  shellListTool
]

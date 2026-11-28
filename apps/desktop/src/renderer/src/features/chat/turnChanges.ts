import type { ToolCallItem } from './ToolCallGroup'
import { commandExitCode, describeToolStats, toolArg } from './toolArgs'

/** 会产生文件写入的工具 */
const WRITE_TOOLS = new Set(['write_file', 'edit_file'])

export interface ChangedFile {
  path: string
  added: number
  removed: number
}

export interface RanCommand {
  command: string
  failed: boolean
}

export interface TurnChanges {
  files: ChangedFile[]
  commands: RanCommand[]
}

/** 从路径里取文件名，兼容两种分隔符 */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/** 一次调用改了多少行；不是写类操作时返回 null */
function deltasOf(call: ToolCallItem): { added: number; removed: number } | null {
  const stats = describeToolStats(call.name, call.args, call.output)
  if (!stats) return null
  return { added: stats.added ?? stats.lines ?? 0, removed: stats.removed ?? 0 }
}

/**
 * 汇总这一轮到底动了什么：改过哪些文件（同一文件多次改动合并）、跑了哪些命令。
 * 只统计写成功的调用——被拒绝或失败的调用没有落盘，写进去反而误导。
 */
export function collectTurnChanges(calls: ToolCallItem[]): TurnChanges {
  const files = new Map<string, ChangedFile>()
  const commands: RanCommand[] = []

  for (const call of calls) {
    if (call.name === 'run_command') {
      const command = toolArg(call.args, 'command')
      if (!command) continue
      const exitCode = commandExitCode(call.output)
      commands.push({
        command,
        failed:
          call.status === 'error' || call.status === 'denied' || (exitCode !== null && exitCode !== 0)
      })
      continue
    }

    if (!WRITE_TOOLS.has(call.name) || call.status !== 'success') continue

    const path = toolArg(call.args, 'path')
    if (!path) continue

    const delta = deltasOf(call)
    if (!delta) continue

    // 同一文件这一轮被改多次时合并行数，别在列表里出现三遍
    const existing = files.get(path)
    if (existing) {
      existing.added += delta.added
      existing.removed += delta.removed
      continue
    }

    files.set(path, {
      path,
      added: delta.added,
      removed: delta.removed
    })
  }

  // 删除改动最多的排前面，其次新增多的，剩下的按路径稳定排序
  const sorted = [...files.values()].sort(
    (left, right) =>
      right.removed - left.removed ||
      right.added - left.added ||
      left.path.localeCompare(right.path)
  )

  return { files: sorted, commands }
}

/** 没有可说的改动时不渲染这一块 */
export function isEmptyChanges(changes: TurnChanges): boolean {
  return changes.files.length === 0 && changes.commands.length === 0
}

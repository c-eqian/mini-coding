import { relative, sep } from 'node:path'
import type { GrantScope } from '@mini-coding/shared'
import { resolveToolPath } from './paths'

/**
 * 写文件的授权范围。
 * 子目录里的文件放开整个目录（覆盖其下层级），根目录下的文件只放开它自己——
 * 保守起见不提供「放开整个项目」，那等于把写权限完全交出去。
 */
export function fileGrantScope(path: string, workspaceRoot: string | null): GrantScope | null {
  if (!workspaceRoot) return null

  let target: string
  try {
    target = resolveToolPath(path, workspaceRoot)
  } catch {
    return null
  }

  const relativePath = relative(workspaceRoot, target).split(sep).join('/')
  const directory = relativePath.includes('/')
    ? relativePath.slice(0, relativePath.lastIndexOf('/'))
    : ''

  return directory
    ? { key: `dir:${directory}`, label: `写 ${directory}/` }
    : { key: `file:${relativePath}`, label: `修改 ${relativePath}` }
}

/**
 * 命令的授权范围：只认第一个词。
 * 带管道、重定向、变量展开的写法没法用前缀概括，这时不给范围，退回按工具名整体授权。
 */
export function commandGrantScope(command: string): GrantScope | null {
  const token = command.trim().split(/\s+/)[0] ?? ''
  if (!token) return null
  if (/[|&;<>()`$\\]/.test(command)) return null

  return { key: `cmd:${token}`, label: `执行 ${token}` }
}

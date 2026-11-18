import { isAbsolute, relative, resolve } from 'node:path'

/**
 * 把模型给出的路径解析为绝对路径。
 * 有工作目录时限制在其范围内，避免越出项目去改别的文件。
 */
export function resolveToolPath(input: string, workspaceRoot: string | null): string {
  if (!workspaceRoot) {
    if (!isAbsolute(input)) {
      throw new Error(`当前会话没有工作目录，只能使用绝对路径：${input}`)
    }
    return input
  }

  const target = isAbsolute(input) ? input : resolve(workspaceRoot, input)
  const rest = relative(workspaceRoot, target)

  if (rest.startsWith('..') || isAbsolute(rest)) {
    throw new Error(`路径超出工作目录范围：${input}`)
  }

  return target
}

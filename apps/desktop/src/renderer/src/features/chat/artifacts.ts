import { isPreviewable, type ToolCall, type ToolStatus } from '@mini-coding/shared'

/** 会产生文件写入的工具 */
const WRITE_TOOLS = new Set(['write_file', 'edit_file'])

export interface Artifact {
  path: string
  name: string
}

/** 从路径里取文件名，兼容两种分隔符 */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/**
 * 挑出这条消息里真正写成功、且类型可预览的文件。
 * 路径直接取自工具调用参数，不去解析工具返回的文本。
 */
export function collectArtifacts(
  calls: ToolCall[] | null,
  statusOf: (callId: string) => ToolStatus | null
): Artifact[] {
  if (!calls || calls.length === 0) return []

  const seen = new Set<string>()
  const artifacts: Artifact[] = []

  for (const call of calls) {
    if (!WRITE_TOOLS.has(call.name)) continue
    if (statusOf(call.id) !== 'success') continue

    let path: unknown
    try {
      path = (JSON.parse(call.arguments || '{}') as { path?: unknown }).path
    } catch {
      continue
    }

    if (typeof path !== 'string' || path.length === 0) continue
    if (!isPreviewable(path)) continue
    if (seen.has(path)) continue

    seen.add(path)
    artifacts.push({ path, name: fileNameOf(path) })
  }

  return artifacts
}

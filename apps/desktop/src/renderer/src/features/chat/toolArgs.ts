/** 展开一次调用时优先展示的参数字段 */
const HINT_KEYS = ['path', 'command', 'pattern', 'cwd']

/** 把模型给出的参数 JSON 格式化后展示 */
export function formatToolArgs(raw: string): string {
  if (!raw.trim()) return '（无参数）'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

/** 参数解析成对象；不是合法 JSON 时给 null */
function parseArgs(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function stringField(parsed: Record<string, unknown> | null, key: string): string {
  const value = parsed?.[key]
  return typeof value === 'string' ? value : ''
}

/** 从参数里挑一个最能说明这次调用在做什么的值 */
export function describeToolArgs(raw: string): string {
  const parsed = parseArgs(raw)
  if (!parsed) return raw.slice(0, 80)

  for (const key of HINT_KEYS) {
    const value = stringField(parsed, key)
    if (value) return value
  }

  const first = Object.values(parsed).find((value) => typeof value === 'string')
  return typeof first === 'string' ? first : ''
}

export interface ToolCallDescription {
  /** 在做什么：读取、编辑、执行…… */
  action: string
  /** 作用对象：文件路径、命令、搜索词 */
  target: string
}

/** 写/改这类操作的体量，用来在折叠行上直接说清「动了多少」 */
export interface ToolCallStats {
  /** 写入的行数（write_file） */
  lines?: number
  /** 新增 / 删除的行数（edit_file） */
  added?: number
  removed?: number
}

/** 行数按内容算，忽略结尾换行带来的空行 */
function countLines(text: string): number {
  const trimmed = text.replace(/\n+$/, '')
  return trimmed === '' ? 0 : trimmed.split('\n').length
}

/** 这次调用改了多少行；不是写类操作时返回 null */
export function describeToolStats(name: string, raw: string): ToolCallStats | null {
  const parsed = parseArgs(raw)

  if (name === 'write_file') {
    const content = stringField(parsed, 'content')
    return content ? { lines: countLines(content) } : null
  }

  if (name === 'edit_file') {
    const oldText = stringField(parsed, 'old_string')
    const newText = stringField(parsed, 'new_string')
    if (!oldText && !newText) return null
    return { added: countLines(newText), removed: countLines(oldText) }
  }

  return null
}

/**
 * 把一次工具调用说成人话。
 * 折叠状态下不显示工具名——用户关心的是「动了哪个文件」，所以只给动词与对象；
 * 工具名留在悬停提示与展开区里。插件工具没有统一的中文动词，退回工具名本身。
 */
export function describeToolCall(name: string, raw: string): ToolCallDescription {
  const parsed = parseArgs(raw)
  const path = stringField(parsed, 'path')
  const shellId = stringField(parsed, 'shell_id')

  switch (name) {
    case 'read_file':
      return { action: '读取', target: path }
    case 'write_file':
      return { action: '写入', target: path }
    case 'edit_file':
      return { action: '编辑', target: path }
    case 'list_dir':
      return { action: '查看目录', target: path || '.' }
    case 'grep': {
      const pattern = stringField(parsed, 'pattern')
      const scope = path && path !== '.' ? ` · ${path}` : ''
      return { action: '搜索', target: `${pattern}${scope}` }
    }
    case 'run_command':
      return { action: '执行', target: stringField(parsed, 'command') }
    case 'shell_start':
      return { action: '启动常驻进程', target: stringField(parsed, 'command') }
    case 'shell_read':
      return { action: '读取进程输出', target: shellId }
    case 'shell_write':
      return { action: '写入进程输入', target: shellId }
    case 'shell_kill':
      return { action: '结束进程', target: shellId }
    case 'shell_list':
      return { action: '查看常驻进程', target: '' }
    case 'web_search':
      return { action: '联网搜索', target: stringField(parsed, 'query') }
    case 'web_fetch':
      return { action: '打开网页', target: stringField(parsed, 'url') }
    case 'task':
      return { action: '派发子任务', target: stringField(parsed, 'description') }
    case 'propose_plans':
      return { action: '给出方案', target: stringField(parsed, 'question') }
    default:
      // 外部工具（MCP）名字是 mcp_<服务器>_<工具>，显示后半段比整串好读
      if (name.startsWith('mcp_')) {
        return { action: '调用外部工具', target: name.slice(4) }
      }
      return { action: name, target: describeToolArgs(raw) }
  }
}

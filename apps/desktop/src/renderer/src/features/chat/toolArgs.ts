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

/**
 * 把一次工具调用说成人话。
 * 折叠状态下不显示工具名——用户关心的是「动了哪个文件」，所以只给动词与对象；
 * 工具名留在悬停提示与展开区里。插件工具没有统一的中文动词，退回工具名本身。
 */
export function describeToolCall(name: string, raw: string): ToolCallDescription {
  const parsed = parseArgs(raw)
  const path = stringField(parsed, 'path')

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
    default:
      return { action: name, target: describeToolArgs(raw) }
  }
}

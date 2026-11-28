/** 展开一次调用时优先展示的参数字段 */
const HINT_KEYS = ['path', 'command', 'pattern', 'cwd']

/** 写入内容在卡片里最多预览这么多行，超出的部分只报总行数 */
const CONTENT_PREVIEW_LINES = 40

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

/** 取参数里的某个字符串字段，参数不合法时给空串 */
export function toolArg(raw: string, key: string): string {
  return stringField(parseArgs(raw), key)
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
  /** 行数：写入的正文行数，或读出来的内容行数 */
  lines?: number
  /** 新增 / 删除的行数（edit_file） */
  added?: number
  removed?: number
  /** 命令的退出码；只在非 0 时给出 */
  exitCode?: number
}

/** 行数按内容算，忽略结尾换行带来的空行 */
function countLines(text: string): number {
  const trimmed = text.replace(/\n+$/, '')
  return trimmed === '' ? 0 : trimmed.split('\n').length
}

/** 读取类工具的输出每行形如「12: 内容」，据此知道读了多少行 */
function readOutputLines(output: string): number | null {
  const match = output.match(/^\d+: /gm)
  return match ? match.length : null
}

/** 命令输出首行固定是「退出码：N」；取不到就不给 */
export function commandExitCode(output: string): number | null {
  const match = /^退出码：(-?\d+)/m.exec(output)
  if (!match) return null
  const code = Number(match[1])
  return Number.isFinite(code) ? code : null
}

/**
 * 这次调用动多少东西。
 * 写入与编辑从参数算，读取与执行得看结果，所以把输出也传进来。
 */
export function describeToolStats(name: string, raw: string, output = ''): ToolCallStats | null {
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

  if (name === 'read_file') {
    const lines = readOutputLines(output)
    return lines === null ? null : { lines }
  }

  if (name === 'run_command') {
    const exitCode = commandExitCode(output)
    return exitCode === null || exitCode === 0 ? null : { exitCode }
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

/** 展开区的差异行 */
export interface DiffRow {
  kind: 'add' | 'remove' | 'context'
  text: string
}

/**
 * 展开一次调用时的正文。
 * 不同的工具该看的东西不一样：写文件看正文、改文件看增删、跑命令看命令本身，
 * 所以这里按工具给出对应的一块，而不是把参数 JSON 直接铺开。
 */
export interface ToolDetail {
  command: { command: string; cwd: string } | null
  diff: DiffRow[] | null
  content: { lines: string[]; total: number } | null
  /** 结果正文；写类操作与参数重复时不给 */
  output: string | null
}

/** 只对比首尾相同的行，中间按「先删后增」给出 */
function textDiff(before: string, after: string): DiffRow[] {
  const old = before === '' ? [] : before.split('\n')
  const next = after === '' ? [] : after.split('\n')

  let head = 0
  while (head < old.length && head < next.length && old[head] === next[head]) head += 1

  let tail = 0
  while (
    tail < old.length - head &&
    tail < next.length - head &&
    old[old.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail += 1
  }

  const rows: DiffRow[] = []
  for (let index = 0; index < head; index += 1) {
    rows.push({ kind: 'context', text: old[index] })
  }
  for (const text of old.slice(head, old.length - tail)) rows.push({ kind: 'remove', text })
  for (const text of next.slice(head, next.length - tail)) rows.push({ kind: 'add', text })
  for (let index = tail; index > 0; index -= 1) {
    rows.push({ kind: 'context', text: old[old.length - index] })
  }

  return rows
}

/** 按工具决定展开后看到什么 */
export function buildToolDetail(name: string, raw: string, output: string): ToolDetail {
  const parsed = parseArgs(raw)
  const empty: ToolDetail = { command: null, diff: null, content: null, output: null }

  if (name === 'edit_file') {
    return {
      ...empty,
      diff: textDiff(stringField(parsed, 'old_string'), stringField(parsed, 'new_string'))
    }
  }

  if (name === 'write_file') {
    const content = stringField(parsed, 'content')
    if (!content) return empty
    const lines = content.split('\n')
    return {
      ...empty,
      content: { lines: lines.slice(0, CONTENT_PREVIEW_LINES), total: lines.length }
    }
  }

  if (name === 'run_command') {
    const command = stringField(parsed, 'command')
    return {
      ...empty,
      command: command ? { command, cwd: stringField(parsed, 'cwd') } : null,
      output: output || null
    }
  }

  // 其余工具的结果本身就是要看的东西：读取的正文、搜索结果、外部工具的返回
  return { ...empty, output: output || null }
}

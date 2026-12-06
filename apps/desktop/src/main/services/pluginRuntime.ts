import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import {
  BUILTIN_TOOLS,
  createPluginParameterSchema,
  resolveToolPath,
  type ToolContext,
  type ToolDefinition
} from '@mini-coding/agent-core'
import {
  describeValidationError,
  pluginCommandSchema,
  pluginToolSchema,
  type PluginCommand,
  type PluginCommandResult,
  type PluginTool
} from '@mini-coding/shared'

/** 单个插件在运行时的状态 */
export interface PluginRuntimeState {
  id: string
  path: string
  enabled: boolean
  name: string
  version: string
  description: string
  tools: PluginTool[]
  commands: PluginCommand[]
  /** 加载失败或被忽略的注册项，都会记在这里 */
  error: string | null
  logs: string[]
}

/** 保留的日志行数，够排查问题即可 */
const MAX_LOGS = 20
/** 一般的宿主调用超时；工具执行给得更宽裕 */
const REQUEST_TIMEOUT_MS = 20_000
const TOOL_TIMEOUT_MS = 60_000
/** execute 类工具可能跑很久，比如一整轮 e2e 测试 */
const EXECUTE_TOOL_TIMEOUT_MS = 180_000
/** 列目录返回的最大条目数，避免一个巨型目录把消息撑爆 */
const MAX_DIR_ENTRIES = 500
/** 插件执行命令的上限；比工具超时略短，让命令先自行结束而不是被外层掐断 */
const MAX_COMMAND_TIMEOUT_MS = 170_000

const states = new Map<string, PluginRuntimeState>()
const pending = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
>()

let host: UtilityProcess | null = null
let nextRequestId = 1

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function appendLog(pluginId: string, message: string): void {
  const state = states.get(pluginId)
  if (!state || !message) return

  state.logs = [...state.logs, message].slice(-MAX_LOGS)
}

/** 启动插件宿主；它跑在独立进程里，崩溃或卡住都不会拖住界面 */
function ensureHost(): UtilityProcess {
  if (host) return host

  const child = utilityProcess.fork(join(__dirname, 'pluginHost.js'), [], {
    serviceName: 'mini-coding-plugin-host'
  })

  child.on('message', (message) => {
    void handleHostMessage(message)
  })

  child.on('exit', () => {
    host = null
    // 宿主没了，已加载的插件全部失效，明确标出来而不是静默降级
    for (const state of states.values()) {
      if (!state.enabled) continue
      state.tools = []
      state.commands = []
      state.error = '插件宿主已退出，请重新启用插件'
    }
  })

  host = child
  return child
}

function reply(id: number, ok: boolean, result: unknown, error?: string): void {
  host?.postMessage({ id, reply: true, ok, result, error })
}

async function handleHostMessage(message: unknown): Promise<void> {
  const payload = message as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object') return

  if (payload.reply) {
    const waiter = pending.get(payload.id as number)
    if (!waiter) return

    pending.delete(payload.id as number)
    clearTimeout(waiter.timer)

    if (payload.ok) waiter.resolve(payload.result)
    else waiter.reject(new Error(String(payload.error ?? '插件执行失败')))
    return
  }

  if (payload.type === 'log') {
    appendLog(String(payload.pluginId ?? ''), String(payload.message ?? ''))
    return
  }

  if (payload.type === 'fs:read' || payload.type === 'fs:write') {
    await handleFileRequest(payload)
    return
  }

  if (payload.type === 'fs:list') {
    await handleListRequest(payload)
    return
  }

  if (payload.type === 'cmd:run') {
    await handleCommandRequest(payload)
  }
}

/** 插件请求读写文件：一律按工作目录范围解析，和内置工具同一套规则 */
async function handleFileRequest(message: Record<string, unknown>): Promise<void> {
  const id = message.id as number
  const workspaceRoot = typeof message.workspaceRoot === 'string' ? message.workspaceRoot : null

  try {
    const target = resolveToolPath(String(message.path ?? ''), workspaceRoot)

    if (message.type === 'fs:read') {
      reply(id, true, await readFile(target, 'utf8'))
      return
    }

    // 父目录不存在时自动创建，与内置 write_file 保持一致
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, String(message.content ?? ''), 'utf8')
    reply(id, true, null)
  } catch (error) {
    // 读取失败常常只是插件在探测文件是否存在，原因已经回给插件，不必再记一条日志
    reply(id, false, null, describeError(error))
  }
}

/** 列目录：同样限定在工作目录内，条目数做上限 */
async function handleListRequest(message: Record<string, unknown>): Promise<void> {
  const id = message.id as number
  const workspaceRoot = typeof message.workspaceRoot === 'string' ? message.workspaceRoot : null

  try {
    const target = resolveToolPath(String(message.path ?? '.'), workspaceRoot)
    const entries = await readdir(target, { withFileTypes: true })

    reply(
      id,
      true,
      entries.slice(0, MAX_DIR_ENTRIES).map((entry) => ({
        name: entry.name,
        directory: entry.isDirectory()
      }))
    )
  } catch (error) {
    reply(id, false, null, describeError(error))
  }
}

/**
 * 执行命令：复用内置 run_command 的实现，因此超时、输出截断、退出码格式都一致。
 * 与内置工具的区别只在于调用方换成了插件，权限确认仍然发生在工具层。
 */
async function handleCommandRequest(message: Record<string, unknown>): Promise<void> {
  const id = message.id as number
  const workspaceRoot = typeof message.workspaceRoot === 'string' ? message.workspaceRoot : null

  try {
    if (!workspaceRoot) throw new Error('当前会话没有工作目录，无法执行命令')

    // cwd 也走同一套越界校验，避免插件把命令放到工作目录之外执行
    const cwd = message.cwd ? resolveToolPath(String(message.cwd), workspaceRoot) : workspaceRoot
    const command = String(message.command ?? '').trim()
    if (!command) throw new Error('命令为空')

    const runCommandTool = BUILTIN_TOOLS.find((tool) => tool.name === 'run_command')
    if (!runCommandTool) throw new Error('缺少命令执行工具')

    const requested = Number(message.timeoutMs)
    const timeoutMs = Math.min(
      Math.max(Number.isFinite(requested) && requested > 0 ? requested : MAX_COMMAND_TIMEOUT_MS, 1000),
      MAX_COMMAND_TIMEOUT_MS
    )

    const output = await runCommandTool.execute(
      { command, cwd, timeout_ms: timeoutMs },
      {
        workspaceRoot,
        signal: new AbortController().signal,
        // 插件工具已经由工具层按 kind 请求过确认，这里不再拦一次
        requestPermission: async () => ({ allowed: true })
      }
    )

    reply(id, true, output)
  } catch (error) {
    reply(id, false, null, describeError(error))
  }
}

function request<T>(
  type: string,
  payload: Record<string, unknown>,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const child = ensureHost()
  const id = nextRequestId
  nextRequestId += 1

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`插件响应超时：${type}`))
    }, timeoutMs)

    pending.set(id, {
      resolve: (value) => resolve(value as T),
      reject,
      timer
    })

    child.postMessage({ id, type, ...payload })
  })
}

function createState(entry: { id: string; path: string; enabled: boolean }): PluginRuntimeState {
  return {
    id: entry.id,
    path: entry.path,
    enabled: entry.enabled,
    name: entry.id,
    version: '',
    description: '',
    tools: [],
    commands: [],
    error: null,
    logs: []
  }
}

/** 校验插件注册上来的工具与命令，把不合规的挑出来而不是整个插件作废 */
function applyRegistrations(
  state: PluginRuntimeState,
  raw: { tools: unknown[]; commands: unknown[] }
): void {
  const problems: string[] = []
  const tools: PluginTool[] = []
  const commands: PluginCommand[] = []

  for (const item of raw.tools) {
    const parsed = pluginToolSchema.safeParse(item)
    if (!parsed.success) {
      problems.push(`工具定义不合法：${describeValidationError(parsed.error)}`)
      continue
    }

    if (BUILTIN_TOOLS.some((builtin) => builtin.name === parsed.data.name)) {
      problems.push(`工具名与内置工具重名，已忽略：${parsed.data.name}`)
      continue
    }

    if (tools.some((tool) => tool.name === parsed.data.name)) {
      problems.push(`同名工具重复注册，已忽略：${parsed.data.name}`)
      continue
    }

    tools.push(parsed.data)
  }

  for (const item of raw.commands) {
    const parsed = pluginCommandSchema.safeParse(item)
    if (!parsed.success) {
      problems.push(`命令定义不合法：${describeValidationError(parsed.error)}`)
      continue
    }

    if (commands.some((command) => command.name === parsed.data.name)) {
      problems.push(`同名命令重复注册，已忽略：${parsed.data.name}`)
      continue
    }

    commands.push(parsed.data)
  }

  state.tools = tools
  state.commands = commands
  state.error = problems.length > 0 ? problems.join('；') : null
}

/**
 * 让宿主与磁盘上的插件保持一致。
 * 停用的插件仍会载入以读取名称说明，但不会注册任何工具。
 */
export async function refreshPlugins(
  entries: { id: string; path: string; enabled: boolean }[]
): Promise<void> {
  const seen = new Set(entries.map((entry) => entry.id))

  for (const id of [...states.keys()]) {
    if (seen.has(id)) continue

    states.delete(id)
    await request('deactivate', { pluginId: id }).catch(() => undefined)
  }

  for (const entry of entries) {
    const state = states.get(entry.id) ?? createState(entry)
    state.path = entry.path
    state.enabled = entry.enabled
    states.set(entry.id, state)

    try {
      const meta = await request<{ name: string; version: string; description: string }>('inspect', {
        pluginId: entry.id,
        path: entry.path
      })

      state.name = meta.name
      state.version = meta.version
      state.description = meta.description
      state.error = null
    } catch (error) {
      state.error = describeError(error)
      state.tools = []
      state.commands = []
      continue
    }

    if (!entry.enabled) {
      state.tools = []
      state.commands = []
      continue
    }

    try {
      applyRegistrations(
        state,
        await request<{ tools: unknown[]; commands: unknown[] }>('activate', {
          pluginId: entry.id,
          path: entry.path
        })
      )
    } catch (error) {
      state.error = describeError(error)
      state.tools = []
      state.commands = []
    }
  }
}

export function listPluginStates(): PluginRuntimeState[] {
  return [...states.values()].sort((left, right) => left.id.localeCompare(right.id))
}

export function hasPlugin(pluginId: string): boolean {
  return states.has(pluginId)
}

/** 交给 Agent 的工具定义；不符合要求或已停用的插件不会出现在这里 */
export function getPluginToolDefinitions(): ToolDefinition[] {
  const definitions: ToolDefinition[] = []

  for (const state of states.values()) {
    if (!state.enabled) continue

    for (const tool of state.tools) {
      definitions.push({
        name: tool.name,
        description: `${tool.description}（来自插件「${state.name}」）`,
        parameters: createPluginParameterSchema(tool.parameters),
        risk: tool.kind,
        summarize: () => `插件「${state.name}」调用 ${tool.name}`,
        execute: (args: unknown, context: ToolContext) =>
          request<string>(
            'tool:run',
            {
              pluginId: state.id,
              tool: tool.name,
              args,
              workspaceRoot: context.workspaceRoot
            },
            // 执行类工具常是跑测试、截图这类长任务，默认 60 秒不够用
            tool.kind === 'execute' ? EXECUTE_TOOL_TIMEOUT_MS : TOOL_TIMEOUT_MS
          )
      })
    }
  }

  return definitions
}

/** 执行插件注册的 `/` 命令 */
export async function runPluginCommand(
  name: string,
  args: string,
  workspaceRoot: string | null
): Promise<PluginCommandResult> {
  const state = [...states.values()].find((item) =>
    item.commands.some((command) => command.name === name)
  )

  if (!state) return { ok: false, message: `没有找到插件命令：/${name}` }

  try {
    const message = await request<string>('command:run', {
      pluginId: state.id,
      command: name,
      args,
      workspaceRoot
    })

    return { ok: true, message: message || undefined }
  } catch (error) {
    return { ok: false, message: describeError(error) }
  }
}

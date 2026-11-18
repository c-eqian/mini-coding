/**
 * 插件宿主：运行在 utilityProcess 里，与界面进程完全隔离。
 *
 * 与主进程之间只通过 parentPort 通信：
 *   - 主进程下发 inspect / activate / tool:run / command:run
 *   - 插件拿到的文件能力都会转成请求回到主进程，由主进程按工作目录范围校验后执行，
 *     因此这里不直接碰文件系统
 *
 * 插件代码里抛出的错误一律转成失败的应答，宿主继续存活。
 */
import { createRequire } from 'node:module'

interface ParentPortLike {
  postMessage: (message: unknown) => void
  on: (event: 'message', listener: (event: { data: unknown }) => void) => void
}

interface PluginModule {
  name?: unknown
  version?: unknown
  description?: unknown
  activate?: unknown
}

interface Registration {
  module: PluginModule
  tools: Record<string, unknown>[]
  commands: Record<string, unknown>[]
}

const parentPort = (process as unknown as { parentPort: ParentPortLike }).parentPort
const pluginRequire = createRequire(__filename)

const registrations = new Map<string, Registration>()
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
let nextRequestId = 1

/** 向主进程发一条请求，等待它的应答 */
function request(type: string, payload: Record<string, unknown>): Promise<unknown> {
  const id = nextRequestId
  nextRequestId += 1

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    parentPort.postMessage({ id, type, ...payload })
  })
}

function postLog(pluginId: string, message: string): void {
  parentPort.postMessage({ type: 'log', pluginId, message })
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function entryOf(pluginId: string): Registration {
  const entry = registrations.get(pluginId)
  if (!entry) throw new Error(`插件尚未加载：${pluginId}`)
  return entry
}

/** 加载插件模块；每次重新加载都清掉 require 缓存，便于改完文件后再启用 */
function loadModule(pluginId: string, path: string): PluginModule {
  const existing = registrations.get(pluginId)
  if (existing) return existing.module

  delete pluginRequire.cache[pluginRequire.resolve(path)]
  const module = pluginRequire(path) as PluginModule

  registrations.set(pluginId, { module, tools: [], commands: [] })
  return module
}

/** 只读元信息，不调用 activate */
function inspect(pluginId: string, path: string): Record<string, unknown> {
  const module = loadModule(pluginId, path)

  return {
    name: typeof module.name === 'string' ? module.name : pluginId,
    version: typeof module.version === 'string' ? module.version : '0.0.0',
    description: typeof module.description === 'string' ? module.description : ''
  }
}

/** 参数声明只保留可跨进程传输的字段 */
function describeParameters(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {}

  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue

    const entry = value as Record<string, unknown>
    result[key] = {
      type: typeof entry.type === 'string' ? entry.type : '',
      description: typeof entry.description === 'string' ? entry.description : '',
      required: entry.required === true
    }
  }

  return result
}

function activate(pluginId: string, path: string): Record<string, unknown> {
  const module = loadModule(pluginId, path)
  if (typeof module.activate !== 'function') {
    throw new Error('插件需要导出一个 activate(api) 函数')
  }

  const entry = entryOf(pluginId)
  // 重新激活时清掉上一轮的注册
  entry.tools = []
  entry.commands = []

  const api = {
    log: (message: unknown): void => postLog(pluginId, String(message)),
    registerTool: (tool: unknown): void => {
      if (tool && typeof tool === 'object') entry.tools.push(tool as Record<string, unknown>)
    },
    registerCommand: (command: unknown): void => {
      if (command && typeof command === 'object') {
        entry.commands.push(command as Record<string, unknown>)
      }
    }
  }

  module.activate(api)

  // 只回传声明信息：run 之类的函数没法跨进程传输，也不该传
  return {
    tools: entry.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      kind: tool.kind,
      parameters: describeParameters(tool.parameters)
    })),
    commands: entry.commands.map((command) => ({
      name: command.name,
      description: command.description
    }))
  }
}

/**
 * 工具执行时拿到的上下文：文件与命令能力都回到主进程执行，并受工作目录范围限制。
 * 命令只对声明了 kind: 'execute' 的工具开放（该声明会让每次调用先请求用户确认）。
 */
function createContext(
  pluginId: string,
  workspaceRoot: string | null,
  canExecute: boolean
): Record<string, unknown> {
  return {
    workspaceRoot,
    log: (message: unknown): void => postLog(pluginId, String(message)),
    readFile: (path: string): Promise<unknown> =>
      request('fs:read', { pluginId, path, workspaceRoot }),
    writeFile: (path: string, content: string): Promise<unknown> =>
      request('fs:write', { pluginId, path, content, workspaceRoot }),
    listDir: (path?: string): Promise<unknown> =>
      request('fs:list', { pluginId, path: path ?? '.', workspaceRoot }),
    runCommand: (
      command: string,
      options: { cwd?: string; timeoutMs?: number } = {}
    ): Promise<unknown> => {
      if (!canExecute) {
        return Promise.reject(new Error("只有声明 kind: 'execute' 的工具才能执行命令"))
      }

      return request('cmd:run', {
        pluginId,
        command,
        cwd: options.cwd ?? null,
        timeoutMs: options.timeoutMs ?? null,
        workspaceRoot
      })
    }
  }
}

async function runTool(message: Record<string, unknown>): Promise<string> {
  const pluginId = String(message.pluginId)
  const toolName = String(message.tool)
  const entry = entryOf(pluginId)

  const tool = entry.tools.find((item) => item.name === toolName)
  if (!tool) throw new Error(`插件没有注册工具：${toolName}`)
  if (typeof tool.run !== 'function') throw new Error(`工具 ${toolName} 缺少 run 方法`)

  const workspaceRoot = typeof message.workspaceRoot === 'string' ? message.workspaceRoot : null
  const result = await (tool.run as (args: unknown, context: unknown) => Promise<unknown>)(
    message.args ?? {},
    createContext(pluginId, workspaceRoot, tool.kind === 'execute')
  )

  if (typeof result === 'string') return result
  return result === undefined || result === null ? '（插件没有返回内容）' : JSON.stringify(result)
}

async function runCommand(message: Record<string, unknown>): Promise<string> {
  const pluginId = String(message.pluginId)
  const entry = entryOf(pluginId)

  const command = entry.commands.find((item) => item.name === message.command)
  if (!command) throw new Error(`插件没有注册命令：${String(message.command)}`)
  if (typeof command.run !== 'function') throw new Error('命令缺少 run 方法')

  const workspaceRoot = typeof message.workspaceRoot === 'string' ? message.workspaceRoot : null
  const result = await (command.run as (args: string, context: unknown) => Promise<unknown>)(
    String(message.args ?? ''),
    // 插件命令不经过工具确认，因此不给执行命令的能力
    createContext(pluginId, workspaceRoot, false)
  )

  if (typeof result === 'string') return result
  return result === undefined || result === null ? '' : JSON.stringify(result)
}

async function dispatch(type: string, message: Record<string, unknown>): Promise<unknown> {
  switch (type) {
    case 'inspect':
      return inspect(String(message.pluginId), String(message.path))
    case 'activate':
      return activate(String(message.pluginId), String(message.path))
    case 'deactivate':
      registrations.delete(String(message.pluginId))
      return null
    case 'tool:run':
      return runTool(message)
    case 'command:run':
      return runCommand(message)
    default:
      throw new Error(`未知的宿主指令：${type}`)
  }
}

async function handleRequest(message: Record<string, unknown>): Promise<void> {
  const id = message.id as number

  try {
    const result = await dispatch(String(message.type), message)
    parentPort.postMessage({ id, reply: true, ok: true, result })
  } catch (error) {
    parentPort.postMessage({ id, reply: true, ok: false, error: describeError(error) })
  }
}

parentPort.on('message', (event) => {
  const message = event.data as Record<string, unknown> | null
  if (!message || typeof message !== 'object') return

  // 主进程对我们请求的应答
  if (message.reply) {
    const waiter = pending.get(message.id as number)
    if (!waiter) return

    pending.delete(message.id as number)
    if (message.ok) waiter.resolve(message.result)
    else waiter.reject(new Error(String(message.error ?? '未知错误')))
    return
  }

  void handleRequest(message)
})

// 插件里的异步错误不应该带走整个宿主
process.on('uncaughtException', (error) => {
  postLog('', `未捕获的异常：${describeError(error)}`)
})

process.on('unhandledRejection', (reason) => {
  postLog('', `未处理的 Promise 拒绝：${describeError(reason)}`)
})

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { ToolDefinition } from '@mini-coding/agent-core'
import {
  defaultMcpSettings,
  mcpSettingsSchema,
  type McpServerConfig,
  type McpSettings,
  type McpServerStatus
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'

const SETTINGS_KEY = 'mcp.settings'
/** 单次请求的等待上限：外部进程可能卡住，不能让一轮对话跟着挂 */
const REQUEST_TIMEOUT_MS = 20_000
const HANDSHAKE_TIMEOUT_MS = 30_000
const PROTOCOL_VERSION = '2024-11-05'

interface PendingCall {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

interface McpToolInfo {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}

  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    env[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
  }

  return env
}

/** 工具名要能被模型安全调用，也只能用字母数字下划线 */
function sanitize(text: string): string {
  return text.replace(/[^a-zA-Z0-9_]/g, '_')
}

/** 与一个 MCP 服务器的 stdio 连接：逐行 JSON-RPC */
class McpConnection {
  readonly config: McpServerConfig
  private child: ChildProcessWithoutNullStreams | null = null
  private pending = new Map<number, PendingCall>()
  private nextId = 1
  private buffer = ''
  private tools: McpToolInfo[] = []
  private error: string | null = null

  constructor(config: McpServerConfig) {
    this.config = config
  }

  /** 启动并完成握手 + 拉取工具列表；失败时如实记下来，不抛给调用方 */
  async connect(): Promise<void> {
    try {
      this.child = spawn(this.config.command, this.config.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: { ...process.env, ...parseEnv(this.config.env) }
      }) as ChildProcessWithoutNullStreams

      this.child.stdout.setEncoding('utf8')
      this.child.stderr.setEncoding('utf8')
      this.child.stdout.on('data', (chunk: string) => this.consume(chunk))
      // stderr 是服务器的日志，读出来但不当作协议内容
      this.child.stderr.on('data', (chunk: string) => {
        const text = chunk.trim()
        if (text) console.warn(`[mcp:${this.config.name}] ${text}`)
      })
      this.child.on('error', (spawnError) => {
        this.error = `启动失败：${spawnError.message}`
      })
      this.child.on('exit', (code) => {
        this.tools = []
        this.error = this.error ?? `进程已退出（退出码 ${code ?? 0}）`
      })

      await this.request(
        'initialize',
        {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'mini-coding', version: '1.0.0' }
        },
        HANDSHAKE_TIMEOUT_MS
      )

      // 握手完成后按协议补一条通知
      this.notify('notifications/initialized', {})

      const listed = (await this.request('tools/list', {}, HANDSHAKE_TIMEOUT_MS)) as {
        tools?: Array<{ name?: string; description?: string; inputSchema?: Record<string, unknown> }>
      }

      this.tools = (listed.tools ?? [])
        .filter((tool) => typeof tool.name === 'string' && tool.name.length > 0)
        .map((tool) => ({
          name: tool.name as string,
          description: tool.description ?? '',
          inputSchema: tool.inputSchema ?? { type: 'object', properties: {} }
        }))

      this.error = null
    } catch (connectError) {
      this.error = connectError instanceof Error ? connectError.message : String(connectError)
      this.tools = []
    }
  }

  private consume(chunk: string): void {
    this.buffer += chunk

    for (;;) {
      const index = this.buffer.indexOf('\n')
      if (index < 0) break

      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (!line) continue

      let message: { id?: number; result?: unknown; error?: { message?: string }; method?: string }
      try {
        message = JSON.parse(line)
      } catch {
        // 非协议内容（服务器往 stdout 打了日志）忽略掉
        continue
      }

      // 服务器反向发来的请求一律拒绝并说明，不做假支持
      if (message.method && message.id !== undefined) {
        this.write({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32601, message: 'mini-coding 目前不支持服务端发起的请求' }
        })
        continue
      }

      if (message.id === undefined) continue

      const call = this.pending.get(message.id)
      if (!call) continue

      this.pending.delete(message.id)
      clearTimeout(call.timer)

      if (message.error) call.reject(new Error(message.error.message ?? 'MCP 返回错误'))
      else call.resolve(message.result)
    }
  }

  private write(payload: unknown): void {
    this.child?.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  private notify(method: string, params: unknown): void {
    this.write({ jsonrpc: '2.0', method, params })
  }

  private request(method: string, params: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
    if (!this.child) return Promise.reject(new Error('连接尚未建立'))

    const id = this.nextId
    this.nextId += 1

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`${method} 超时（${timeoutMs}ms）`))
      }, timeoutMs)

      this.pending.set(id, { resolve, reject, timer })
      this.write({ jsonrpc: '2.0', id, method, params })
    })
  }

  /** 调用一个工具，把返回的内容拼成文本 */
  async callTool(name: string, args: unknown, signal: AbortSignal): Promise<string> {
    if (signal.aborted) throw new Error('已取消')
    if (this.error) throw new Error(this.error)

    const result = (await this.request('tools/call', {
      name,
      arguments: args ?? {}
    })) as { content?: Array<{ type?: string; text?: string }>; isError?: boolean }

    const text = (result.content ?? [])
      .map((block) => (block.type === 'text' ? (block.text ?? '') : `[${block.type ?? '内容'}]`))
      .join('\n')
      .trim()

    const body = text || '（这个工具没有返回文本内容）'
    return result.isError ? `调用出错：${body}` : body
  }

  list(): McpToolInfo[] {
    return this.tools
  }

  status(): McpServerStatus {
    return {
      id: this.config.id,
      name: this.config.name,
      command: this.config.command,
      enabled: this.config.enabled,
      readOnly: this.config.readOnly,
      connected: this.tools.length > 0 && !this.error,
      toolNames: this.tools.map((tool) => tool.name),
      error: this.error
    }
  }

  dispose(): void {
    for (const call of this.pending.values()) {
      clearTimeout(call.timer)
      call.reject(new Error('连接已关闭'))
    }
    this.pending.clear()

    this.child?.kill()
    this.child = null
  }
}

const connections = new Map<string, McpConnection>()
/** 限定名到「哪个服务器上的哪个工具」的映射 */
const toolIndex = new Map<string, { serverId: string; toolName: string }>()
const lastStatus = new Map<string, McpServerStatus>()

export function getMcpSettings(): McpSettings {
  const parsed = mcpSettingsSchema.safeParse(readPreference<unknown>(SETTINGS_KEY))
  return parsed.success ? parsed.data : defaultMcpSettings()
}

export function saveMcpSettings(input: McpSettings): McpSettings {
  const settings = mcpSettingsSchema.parse(input)
  writePreference(SETTINGS_KEY, settings)
  return settings
}

export function mcpStatuses(): McpServerStatus[] {
  return getMcpSettings().servers.map((server) => {
    const live = connections.get(server.id)
    if (live) return live.status()
    return (
      lastStatus.get(server.id) ?? {
        id: server.id,
        name: server.name,
        command: server.command,
        enabled: server.enabled,
        readOnly: server.readOnly,
        connected: false,
        toolNames: [],
        error: null
      }
    )
  })
}

/** 按当前设置重建连接；设置变了或应用启动时调用 */
export async function reloadMcpServers(): Promise<McpServerStatus[]> {
  for (const connection of connections.values()) connection.dispose()
  connections.clear()
  toolIndex.clear()
  lastStatus.clear()

  const settings = getMcpSettings()
  const enabled = settings.servers.filter((server) => server.enabled)

  await Promise.all(
    enabled.map(async (server) => {
      const connection = new McpConnection(server)
      await connection.connect()

      connections.set(server.id, connection)
      lastStatus.set(server.id, connection.status())

      for (const tool of connection.list()) {
        toolIndex.set(qualifiedName(server, tool.name), { serverId: server.id, toolName: tool.name })
      }
    })
  )

  return mcpStatuses()
}

export function stopMcpServers(): void {
  for (const connection of connections.values()) connection.dispose()
  connections.clear()
  toolIndex.clear()
}

function qualifiedName(server: McpServerConfig, toolName: string): string {
  return `mcp_${sanitize(server.id)}_${sanitize(toolName)}`
}

/**
 * 把已连接的 MCP 工具映射成普通工具定义。
 * 风险等级按服务器的「只读」开关走：勾了就不弹确认，没勾一律按执行类处理。
 */
export function getMcpToolDefinitions(): ToolDefinition[] {
  const definitions: ToolDefinition[] = []

  for (const connection of connections.values()) {
    for (const tool of connection.list()) {
      definitions.push({
        name: qualifiedName(connection.config, tool.name),
        description: `[${connection.config.name}] ${tool.description || tool.name}`,
        // 参数直接用服务器给的 JSON Schema，注册表会优先用它
        jsonSchema: tool.inputSchema,
        risk: connection.config.readOnly ? 'read' : 'execute',
        summarize: (args) =>
          `调用 ${connection.config.name} 的 ${tool.name}（${JSON.stringify(args).slice(0, 80)}）`,
        execute: async (args, context) => {
          const target = toolIndex.get(qualifiedName(connection.config, tool.name))
          if (!target) return `工具已不可用：${tool.name}`

          try {
            return await connection.callTool(target.toolName, args, context.signal)
          } catch (error) {
            return `调用失败：${error instanceof Error ? error.message : String(error)}`
          }
        }
      })
    }
  }

  return definitions
}

/** 有没有可用的 MCP 工具，用来决定要不要把能力加进注册表 */
export function hasMcpTools(): boolean {
  return toolIndex.size > 0
}

export { sanitize as sanitizeMcpName, parseEnv as parseMcpEnv, REQUEST_TIMEOUT_MS }

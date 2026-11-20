import { z } from 'zod'

/** MCP 服务器：命令、参数、环境变量都由用户自己填 */
export const mcpServerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  command: z.string().min(1),
  args: z.array(z.string()),
  /** 每行一个 KEY=VALUE */
  env: z.string(),
  /** 该服务器的工具是否只读；勾上后调用不需要确认 */
  readOnly: z.boolean(),
  enabled: z.boolean()
})

export type McpServerConfig = z.infer<typeof mcpServerSchema>

/** 运行状态：工具数量与最近一次错误，界面上要如实显示 */
export const mcpServerStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  command: z.string(),
  enabled: z.boolean(),
  readOnly: z.boolean(),
  /** 已连接并拿到工具列表 */
  connected: z.boolean(),
  toolNames: z.array(z.string()),
  error: z.string().nullable()
})

export type McpServerStatus = z.infer<typeof mcpServerStatusSchema>

export const mcpSettingsSchema = z.object({
  servers: z.array(mcpServerSchema)
})

export type McpSettings = z.infer<typeof mcpSettingsSchema>

export function defaultMcpSettings(): McpSettings {
  return { servers: [] }
}

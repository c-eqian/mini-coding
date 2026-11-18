import { z } from 'zod'
import { toolRiskSchema } from './agent'

/** 插件参数支持的取值类型，够表达大多数工具 */
const PARAMETER_TYPES = ['string', 'number', 'boolean'] as const

/** 插件声明的一个参数；这是插件与主进程之间可序列化的最小描述 */
export const pluginParameterSchema = z.object({
  type: z
    .string()
    .refine((value): value is (typeof PARAMETER_TYPES)[number] => PARAMETER_TYPES.includes(value as never), {
      message: '只支持 string / number / boolean'
    }),
  description: z.string().default(''),
  required: z.boolean().default(false)
})

export type PluginParameter = z.infer<typeof pluginParameterSchema>

/** 插件注册的工具 */
export const pluginToolSchema = z.object({
  name: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/, { message: '只能用字母、数字、下划线和连字符，且不超过 64 个字符' }),
  description: z.string().min(1, { message: '不能为空' }),
  /** 决定是否需要在执行前请求用户确认 */
  kind: toolRiskSchema,
  parameters: z.record(pluginParameterSchema).default({})
})

export type PluginTool = z.infer<typeof pluginToolSchema>

/** 插件注册的 `/` 命令 */
export const pluginCommandSchema = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9-]{1,32}$/, { message: '只能用半角小写字母、数字和连字符' }),
  description: z.string().min(1, { message: '不能为空' })
})

export type PluginCommand = z.infer<typeof pluginCommandSchema>

/** 设置页展示的插件条目 */
export const pluginViewSchema = z.object({
  /** 插件文件名去掉扩展名 */
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: z.string(),
  /** 插件文件绝对路径 */
  path: z.string(),
  /** 是否随应用发布的内置插件 */
  builtin: z.boolean(),
  enabled: z.boolean(),
  tools: z.array(pluginToolSchema),
  commands: z.array(pluginCommandSchema),
  /** 加载失败原因；有值表示这个插件不可用 */
  error: z.string().nullable(),
  /** 插件最近输出的日志，方便排查 */
  logs: z.array(z.string())
})

export type PluginView = z.infer<typeof pluginViewSchema>

export const setPluginEnabledInputSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean()
})

export type SetPluginEnabledInput = z.infer<typeof setPluginEnabledInputSchema>

export const pluginIdInputSchema = z.object({
  id: z.string().min(1)
})

export type PluginIdInput = z.infer<typeof pluginIdInputSchema>

/** 执行插件注册的 `/` 命令；projectPath 用于插件里的读写落在当前项目内 */
export const runPluginCommandInputSchema = z.object({
  name: z.string().min(1),
  args: z.string(),
  projectPath: z.string().nullable().optional()
})

export type RunPluginCommandInput = z.infer<typeof runPluginCommandInputSchema>

export const pluginCommandResultSchema = z.object({
  ok: z.boolean(),
  message: z.string().optional()
})

export type PluginCommandResult = z.infer<typeof pluginCommandResultSchema>

/** 导入结果；失败时 message 说明原因 */
export const pluginImportResultSchema = z.object({
  ok: z.boolean(),
  plugin: pluginViewSchema.nullable(),
  message: z.string().optional()
})

export type PluginImportResult = z.infer<typeof pluginImportResultSchema>

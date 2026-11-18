import type { z } from 'zod'
import type { ToolCall, ToolRisk } from '@mini-coding/shared'

/** 请求用户放行某次工具调用所需的信息 */
export interface PermissionPrompt {
  call: ToolCall
  risk: ToolRisk
  /** 给用户看的一句话说明 */
  summary: string
}

/** 工具执行时可用的上下文，由宿主（主进程）注入 */
export interface ToolContext {
  /** 工作目录；为空时只接受绝对路径 */
  workspaceRoot: string | null
  signal: AbortSignal
  /** 请求用户放行，返回是否允许执行 */
  requestPermission: (prompt: PermissionPrompt) => Promise<boolean>
}

/** 擦除参数类型后的工具定义，供注册表与循环统一持有 */
export interface ToolDefinition {
  name: string
  description: string
  /** 参数定义，会转成 JSON Schema 交给模型 */
  parameters: z.ZodTypeAny
  risk: ToolRisk
  /** 需要确认时展示给用户的一句话说明 */
  summarize: (args: unknown) => string
  /** 执行并返回给模型看的文本结果 */
  execute: (args: unknown, context: ToolContext) => Promise<string>
}

/**
 * 声明一个工具。
 * 保留具体参数类型，方便实现里直接拿到强类型的 args；
 * 返回时擦成 ToolDefinition，避免泛型方差把不同工具挡在同一个数组外面。
 */
export function defineTool<Shape extends z.ZodTypeAny>(definition: {
  name: string
  description: string
  parameters: Shape
  risk: ToolRisk
  summarize: (args: z.infer<Shape>) => string
  execute: (args: z.infer<Shape>, context: ToolContext) => Promise<string>
}): ToolDefinition {
  // 入参在调用前已经按 parameters 校验过，这里的类型擦除是安全的
  return definition as unknown as ToolDefinition
}

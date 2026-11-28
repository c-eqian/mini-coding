import type { z } from 'zod'
import type { GrantScope, ToolCall, ToolRisk } from '@mini-coding/shared'
import type { IgnoreMatcher } from './gitignore'
import type { ShellRunner } from './shell'
import type { WebSearchRunner } from './web'
import type { TaskRunner } from '../task'

/** 请求用户放行某次工具调用所需的信息 */
export interface PermissionPrompt {
  call: ToolCall
  risk: ToolRisk
  /** 给用户看的一句话说明 */
  summary: string
}

/** 用户对一次确认的结果；note 会原样回给模型，用来解释「为什么没执行」 */
export interface PermissionOutcome {
  allowed: boolean
  /** 不给时用默认的「用户拒绝」说明 */
  note?: string
}

/** 模型给出的一个候选方案 */
export interface ChoiceOption {
  title: string
  summary: string
  tradeoffs?: string[]
}

/** 请用户在候选里挑一条 */
export interface ChoicePrompt {
  question: string
  /** 调研到的现状与参考做法 */
  research?: string | null
  options: ChoiceOption[]
  /** 推荐哪一条（从 0 开始）；多方案时由模型给出 */
  recommendedIndex?: number | null
  /** 为什么推荐它，一句话 */
  recommendReason?: string | null
}

export interface ChoiceOutcome {
  /** 选中的下标；null 表示用户放弃 */
  index: number | null
  /** 原样回给模型的说明 */
  note: string
}

/** 工具执行时可用的上下文，由宿主（主进程）注入 */
export interface ToolContext {
  /** 工作目录；为空时只接受绝对路径 */
  workspaceRoot: string | null
  signal: AbortSignal
  /** 项目 .gitignore 的规则，没有该文件时为 null */
  ignore?: IgnoreMatcher | null
  /**
   * 工具真正执行前的钩子，宿主用它给将被改写的文件留快照。
   * 抛错不会中断工具本身，失败由宿主自己记录。
   */
  beforeTool?: (call: ToolCall, risk: ToolRisk) => Promise<void>
  /** 请求用户放行；返回是否执行，以及需要转达给模型的说明 */
  requestPermission: (prompt: PermissionPrompt) => Promise<PermissionOutcome>
  /** 请用户在候选方案里挑一条；宿主不支持时工具会明确报错 */
  requestChoice?: (prompt: ChoicePrompt) => Promise<ChoiceOutcome>
  /** 常驻进程能力；宿主不提供时常驻类工具会明确报错 */
  shell?: ShellRunner | null
  /** 联网检索能力；关闭联网工具时宿主不注入，相关工具也不会注册 */
  web?: WebSearchRunner | null
  /** 子任务能力；子智能体继承本上下文，但拿不到它自己（不能再往下派发） */
  task?: TaskRunner | null
}

/** 擦除参数类型后的工具定义，供注册表与循环统一持有 */
export interface ToolDefinition {
  name: string
  description: string
  /** 参数定义，会转成 JSON Schema 交给模型；给了 jsonSchema 时可以不填 */
  parameters?: z.ZodTypeAny
  risk: ToolRisk
  /** 需要确认时展示给用户的一句话说明 */
  summarize: (args: unknown) => string
  /**
   * 这次调用能放开的范围；由各工具自己声明，因为只有它知道哪些参数算「同一个范围」。
   * 返回 null 表示只能按工具名整体放开。
   */
  grantScope?: (args: unknown, workspaceRoot: string | null) => GrantScope | null
  /** 工具依赖的宿主能力名；宿主没提供这项能力时不会把它注册进来 */
  capability?: string
  /**
   * 现成的 JSON Schema。
   * 外部工具（MCP 等）本来就带 schema，没必要绕一圈再转回来，注册表会优先用它。
   */
  jsonSchema?: Record<string, unknown>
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
  grantScope?: (args: z.infer<Shape>, workspaceRoot: string | null) => GrantScope | null
  capability?: string
  execute: (args: z.infer<Shape>, context: ToolContext) => Promise<string>
}): ToolDefinition {
  // 入参在调用前已经按 parameters 校验过，这里的类型擦除是安全的
  return definition as unknown as ToolDefinition
}

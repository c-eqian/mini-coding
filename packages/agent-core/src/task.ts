import type { TokenUsage } from '@mini-coding/shared'

/** 一次子任务请求 */
export interface TaskRequest {
  description: string
  /** 额外允许的工具名；只读工具本来就可用 */
  tools?: string[]
}

export interface TaskResult {
  /** 交回主智能体的结论 */
  summary: string
  /** 子智能体用了几步 */
  steps: number
  usage: TokenUsage | null
  /** 达到步数上限而中断，结论可能不完整 */
  truncated: boolean
}

/**
 * 宿主注入的子任务能力。
 * 子智能体要不要单独跑、能不能并行、用哪个模型都是宿主的事，这里只描述要什么。
 */
export interface TaskRunner {
  run(request: TaskRequest, signal: AbortSignal): Promise<TaskResult>
}

/**
 * 子智能体的系统提示。
 * 它与主对话完全隔离，所以结论必须自足——主智能体看不到它的中间过程。
 */
export const SUB_AGENT_PROMPT = `你是子智能体：只负责完成一个子任务，有自己独立的上下文，看不到主对话，只看得到下面的任务描述。

请用工具把事实查清楚，然后给出简明结论。结论要自足：调用你的人只能看到你最后这段话。不要复述任务描述，不要写客套话，直接给结论，最多 20 行。
如果查不到，直接说查不到以及试过什么，不要编造。`

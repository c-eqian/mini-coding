import {
  createToolRegistry,
  runAgent,
  SUB_AGENT_PROMPT,
  type TaskRequest,
  type TaskResult,
  type TaskRunner,
  type ToolContext,
  type ToolDefinition
} from '@mini-coding/agent-core'
import { createProvider, type ProviderConfig } from '@mini-coding/llm'
import type { TokenUsage } from '@mini-coding/shared'

/** 子智能体的步数上限：够查清一件事，又不至于烧掉太多 token */
const MAX_SUB_STEPS = 12
/** 结论只留这么多字符，超出的部分截断 */
const MAX_SUMMARY_CHARS = 4000

/** 逐项累加数字字段，避免依赖 TokenUsage 的具体字段名 */
function addUsage(total: TokenUsage | null, next: TokenUsage | null): TokenUsage | null {
  if (!next) return total
  if (!total) return next

  const merged = { ...total } as Record<string, number>
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === 'number') merged[key] = (merged[key] ?? 0) + value
  }

  return merged as unknown as TokenUsage
}

/**
 * 子任务运行器。
 * 子智能体用独立的上下文，工具集从本轮注册的工具里挑：
 * 只读工具默认可用，写与执行类工具必须被模型点名才放开，且永远拿不到 `task` 自己（不能递归派发）。
 */
export function createTaskRunner(options: {
  providerConfig: ProviderConfig | null
  model: string | null
  definitions: ToolDefinition[]
  /** 父级上下文，取用时才求值——它和运行器在同一个对象里互相引用 */
  context: () => ToolContext
}): TaskRunner | null {
  const providerConfig = options.providerConfig
  const model = options.model
  if (!providerConfig || !model) return null

  return {
    async run(request: TaskRequest, signal: AbortSignal): Promise<TaskResult> {
      const named = new Set(request.tools ?? [])
      const usable = options.definitions.filter((definition) => {
        if (definition.name === 'task') return false
        return definition.risk === 'read' || named.has(definition.name)
      })

      const provider = createProvider(providerConfig)
      const parent = options.context()

      let steps = 0
      let summary = ''
      let usage: TokenUsage | null = null
      let truncated = false

      for await (const event of runAgent({
        provider,
        model,
        messages: [
          { role: 'system', content: SUB_AGENT_PROMPT },
          { role: 'user', content: request.description }
        ],
        tools: createToolRegistry(usable),
        // 继承父级上下文：同样的确认闸门、常驻进程与联网能力，但没有 task
        toolContext: { ...parent, task: null },
        maxSteps: MAX_SUB_STEPS,
        signal
      })) {
        if (event.type === 'assistant_turn') {
          steps += 1
          if (event.content.trim()) summary = event.content
          usage = addUsage(usage, event.usage)
        }

        if (event.type === 'capped') truncated = true
      }

      return {
        summary: summary.slice(0, MAX_SUMMARY_CHARS),
        steps,
        usage,
        truncated
      }
    }
  }
}

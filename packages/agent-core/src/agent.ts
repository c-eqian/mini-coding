import type { ChatMessage } from '@mini-coding/llm'
import type { TokenUsage, ToolCall, ToolResult } from '@mini-coding/shared'
import type { AgentEvent, AgentRunOptions } from './types'

const DEFAULT_MAX_STEPS = 24
/** 回传给模型的单条工具输出上限 */
const MAX_TOOL_OUTPUT_CHARS = 20_000

function describeError(error: unknown): string {
  if (error instanceof Error) {
    // 用户主动中断不是异常状态，单独给一个可读的说法
    if (error.name === 'AbortError') return '已中断'
    return error.message
  }
  return String(error)
}

function truncate(text: string): string {
  if (text.length <= MAX_TOOL_OUTPUT_CHARS) return text
  return `${text.slice(0, MAX_TOOL_OUTPUT_CHARS)}\n…（结果过长已截断）`
}

/** 执行一次工具调用：解析参数、按风险等级请求确认、跑工具、归一化结果 */
async function executeCall(call: ToolCall, options: AgentRunOptions): Promise<ToolResult> {
  const startedAt = Date.now()
  const failed = (output: string): ToolResult => ({
    callId: call.id,
    name: call.name,
    status: 'error',
    output,
    durationMs: Date.now() - startedAt
  })

  const definition = options.tools?.get(call.name)
  if (!definition) return failed(`未知工具：${call.name}`)

  let raw: unknown
  try {
    raw = call.arguments.trim() ? JSON.parse(call.arguments) : {}
  } catch {
    return failed(`工具参数不是合法 JSON：${call.arguments}`)
  }

  // 外部工具（MCP 等）没有本地 schema，参数原样交给它自己校验
  let args: unknown = raw
  if (definition.parameters) {
    const parsed = definition.parameters.safeParse(raw)
    if (!parsed.success) {
      return failed(`工具参数校验失败：${parsed.error.issues.map((issue) => issue.message).join('；')}`)
    }
    args = parsed.data
  }

  const context = options.toolContext
  if (!context) return failed('缺少工具执行上下文')

  if (definition.risk !== 'read') {
    const outcome = await context.requestPermission({
      call,
      risk: definition.risk,
      summary: definition.summarize(args)
    })

    if (!outcome.allowed || options.signal.aborted) {
      return {
        callId: call.id,
        name: call.name,
        status: 'denied',
        output: outcome.note ?? '用户拒绝执行该工具，请换一种方式或先询问用户。',
        durationMs: Date.now() - startedAt
      }
    }
  }

  try {
    // 留底必须发生在工具动手之前；失败不能拦住这一轮
    try {
      await context.beforeTool?.(call, definition.risk)
    } catch {
      // 宿主自己会记录留底失败
    }

    const output = await definition.execute(args, context)
    return {
      callId: call.id,
      name: call.name,
      status: 'success',
      output: truncate(output),
      durationMs: Date.now() - startedAt
    }
  } catch (error) {
    return failed(describeError(error))
  }
}

/**
 * 跑一轮完整生成。
 * 模型每次返回工具调用时执行工具并把结果回填，再进入下一轮；
 * 直到模型不再请求工具、达到步数上限或被中断。
 */
export async function* runAgent(options: AgentRunOptions): AsyncIterable<AgentEvent> {
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS
  const messages: ChatMessage[] = [...options.messages]
  const specs = options.provider.capabilities.tools ? (options.tools?.specs ?? []) : []

  for (let step = 0; step < maxSteps; step += 1) {
    let content = ''
    let reasoning = ''
    let usage: TokenUsage | null = null
    const calls: ToolCall[] = []

    try {
      for await (const chunk of options.provider.streamChat({
        model: options.model,
        messages,
        tools: specs.length > 0 ? specs : undefined,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        signal: options.signal
      })) {
        switch (chunk.type) {
          case 'text':
            content += chunk.delta
            yield { type: 'text', delta: chunk.delta }
            break
          case 'reasoning':
            reasoning += chunk.delta
            yield { type: 'reasoning', delta: chunk.delta }
            break
          case 'tool_call':
            calls.push(chunk.call)
            yield { type: 'tool_call', call: chunk.call }
            break
          case 'usage':
            usage = chunk.usage
            break
          default:
            break
        }
      }
    } catch (error) {
      yield { type: 'error', message: describeError(error) }
      return
    }

    if (options.signal.aborted) return

    yield {
      type: 'assistant_turn',
      content,
      reasoning,
      toolCalls: calls.length > 0 ? calls : null,
      usage
    }

    if (calls.length === 0) return

    messages.push({ role: 'assistant', content, toolCalls: calls })

    for (const call of calls) {
      if (options.signal.aborted) return

      const result = await executeCall(call, options)
      yield { type: 'tool_result', result }

      messages.push({ role: 'tool', content: result.output, toolCallId: call.id })
    }

    // 工具输出可能把上下文顶到上限；到了就停在这里，让下一轮先压缩再继续
    const stopReason = options.shouldStop?.(messages)
    if (stopReason) {
      yield { type: 'capped', message: stopReason }
      return
    }
  }

  // 步数用完不是失败：本轮已经产出的内容照常保留，只是不再继续调用工具
  yield { type: 'capped', message: `已达到工具调用步数上限（${maxSteps}），可继续追问` }
}

import { randomUUID } from 'node:crypto'
import {
  BUILTIN_TOOLS,
  createToolRegistry,
  estimateTokens,
  runAgent,
  type ToolContext
} from '@mini-coding/agent-core'
import { createProvider, type ChatMessage } from '@mini-coding/llm'
import type {
  AgentRunInput,
  AgentStreamEvent,
  PermissionRequest
} from '@mini-coding/shared'
import { appendMessage, listMessages } from '../storage/messageRepository'
import { findModelConfig } from '../storage/modelConfigRepository'
import { findProject } from '../storage/projectRepository'
import { findSession } from '../storage/sessionRepository'
import { prepareRunContext } from './contextService'
import { captureMemoryFromTurn } from './memoryService'
import { cancelPermissionsForRun, createPermissionGate } from './permissionService'
import { getPluginToolDefinitions } from './pluginRuntime'

/** 文本与思考增量的合并间隔，避免逐字触发高频 IPC 事件 */
const FLUSH_INTERVAL_MS = 40

export interface AgentRunHandlers {
  onStream: (event: AgentStreamEvent) => void
  onPermission: (request: PermissionRequest) => void
}

const activeRuns = new Map<string, AbortController>()

/** 中断指定生成；等待确认中的工具调用一并按拒绝处理 */
export function abortAgentRun(runId: string): void {
  activeRuns.get(runId)?.abort()
  cancelPermissionsForRun(runId)
}

/** 退出前终止所有在跑的生成 */
export function abortAllAgentRuns(): void {
  for (const runId of activeRuns.keys()) abortAgentRun(runId)
  activeRuns.clear()
}

/** 启动一次生成，立刻返回 runId，实际过程在后台推进 */
export function startAgentRun(input: AgentRunInput, handlers: AgentRunHandlers): string {
  const runId = randomUUID()
  const controller = new AbortController()
  activeRuns.set(runId, controller)

  void executeRun(runId, input, controller, handlers).finally(() => {
    activeRuns.delete(runId)
  })

  return runId
}

async function executeRun(
  runId: string,
  input: AgentRunInput,
  controller: AbortController,
  handlers: AgentRunHandlers
): Promise<void> {
  const session = findSession(input.sessionId)
  if (!session) {
    handlers.onStream({ runId, sessionId: input.sessionId, type: 'error', message: '会话不存在' })
    return
  }

  const emit = (event: AgentStreamEvent): void => handlers.onStream(event)
  const fail = (message: string): void => emit({ runId, sessionId: session.id, type: 'error', message })

  const modelConfigId = input.modelConfigId ?? session.modelConfigId
  const modelConfig = modelConfigId ? findModelConfig(modelConfigId) : null
  if (!modelConfig) {
    fail('请先在设置里配置并选择一个模型')
    return
  }

  // 具体用哪个模型：本次指定 > 会话记住的 > 连接的默认
  const model =
    input.model ?? session.model ?? modelConfig.model ?? modelConfig.models[0] ?? null
  if (!model) {
    fail('该模型连接下还没有可用模型')
    return
  }

  // 新输入落库；重试时不重复写入同一条用户消息
  if (input.prompt) {
    appendMessage({ sessionId: session.id, role: 'user', content: input.prompt })
  }

  const project = session.projectId ? findProject(session.projectId) : null

  // 工具 schema 每轮都会发给模型，先建出来：压缩阈值与上下文用量都要把它算进去
  const tools = createToolRegistry([...BUILTIN_TOOLS, ...getPluginToolDefinitions()])

  // 组装这一轮要发送的上下文：历史过长时先压缩，项目记忆与本轮技能一并注入。
  // 压缩只影响这次发送的内容，库里存的消息保持原样。
  const context = await prepareRunContext({
    sessionId: session.id,
    skillIds: input.skillIds,
    signal: controller.signal,
    toolTokens: estimateTokens(JSON.stringify(tools.specs))
  })
  const messages: ChatMessage[] = [
    { role: 'system', content: context.systemPrompt },
    ...context.chatMessages
  ]

  const provider = createProvider({
    providerId: modelConfig.providerId,
    baseUrl: modelConfig.baseUrl,
    apiKey: modelConfig.apiKey
  })

  const gate = createPermissionGate(runId, handlers.onPermission)
  const toolContext: ToolContext = {
    workspaceRoot: project?.path ?? null,
    signal: controller.signal,
    requestPermission: (prompt) =>
      gate.request({
        sessionId: session.id,
        call: prompt.call,
        risk: prompt.risk,
        summary: prompt.summary
      })
  }

  const batcher = createDeltaBatcher(runId, session.id, emit)
  let pendingContent = ''
  let pendingReasoning = ''
  let producedOutput = false
  let failure: string | null = null
  /** 跑到工具步数上限时的说明，收尾时一并告诉用户 */
  let cappedNotice: string | null = null

  for await (const event of runAgent({
    provider,
    model,
    messages,
    signal: controller.signal,
    tools,
    toolContext
  })) {
    switch (event.type) {
      case 'text':
        pendingContent += event.delta
        batcher.pushText(event.delta)
        break

      case 'reasoning':
        pendingReasoning += event.delta
        batcher.pushReasoning(event.delta)
        break

      case 'tool_call':
        emit({ runId, sessionId: session.id, type: 'tool_call', call: event.call })
        break

      case 'assistant_turn': {
        batcher.flush()

        const hasContent = event.content.length > 0
        if (!hasContent && !event.toolCalls) break

        producedOutput = true
        const message = appendMessage({
          sessionId: session.id,
          role: 'assistant',
          content: event.content,
          reasoning: event.reasoning || null,
          toolCalls: event.toolCalls,
          usage: event.usage
        })

        pendingContent = ''
        pendingReasoning = ''
        emit({ runId, sessionId: session.id, type: 'turn', message })
        break
      }

      case 'tool_result': {
        batcher.flush()
        appendMessage({
          sessionId: session.id,
          role: 'tool',
          content: event.result.output,
          toolCallId: event.result.callId,
          toolStatus: event.result.status
        })
        emit({ runId, sessionId: session.id, type: 'tool_result', result: event.result })
        break
      }

      case 'capped':
        cappedNotice = event.message
        break

      case 'error':
        failure = event.message
        break

      default:
        break
    }
  }

  batcher.flush()

  if (controller.signal.aborted) {
    // 中断时保留已经生成的内容，避免用户白等
    const message = pendingContent
      ? appendMessage({
          sessionId: session.id,
          role: 'assistant',
          content: pendingContent,
          reasoning: pendingReasoning || null,
          usage: null
        })
      : undefined
    emit({ runId, sessionId: session.id, type: 'aborted', message })
    return
  }

  if (failure) {
    fail(failure)
    return
  }

  if (!producedOutput) {
    fail('模型没有返回内容')
    return
  }

  // 因为步数上限停下来时先说明一句，再收尾
  if (cappedNotice) {
    emit({ runId, sessionId: session.id, type: 'capped', message: cappedNotice })
  }

  emit({ runId, sessionId: session.id, type: 'done' })

  // 一轮结束后顺手沉淀项目记忆：提炼失败不影响这一轮的结果，因此不等待
  void captureMemoryFromTurn({
    projectPath: project?.path ?? null,
    provider,
    model,
    messages: listMessages(session.id)
  }).catch(() => undefined)
}

/** 合并文本 / 思考增量后按固定间隔推送，减少 IPC 事件数量 */
function createDeltaBatcher(runId: string, sessionId: string, emit: (event: AgentStreamEvent) => void) {
  let text = ''
  let reasoning = ''
  let timer: NodeJS.Timeout | null = null

  function flush(): void {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (text) {
      emit({ runId, sessionId, type: 'text', delta: text })
      text = ''
    }
    if (reasoning) {
      emit({ runId, sessionId, type: 'reasoning', delta: reasoning })
      reasoning = ''
    }
  }

  function schedule(): void {
    if (timer) return
    timer = setTimeout(flush, FLUSH_INTERVAL_MS)
  }

  return {
    pushText(delta: string): void {
      text += delta
      schedule()
    },
    pushReasoning(delta: string): void {
      reasoning += delta
      schedule()
    },
    flush
  }
}

import { randomUUID } from 'node:crypto'
import {
  BUILTIN_TOOLS,
  createToolRegistry,
  estimateMessagesTokens,
  estimateTokens,
  loadIgnoreMatcher,
  resolveToolPath,
  runAgent,
  type ToolContext
} from '@mini-coding/agent-core'
import { createProvider, type ChatMessage } from '@mini-coding/llm'
import type {
  AgentRunInput,
  AgentStreamEvent,
  ChoiceRequest,
  PermissionRequest
} from '@mini-coding/shared'
import { appendMessage, listMessages } from '../storage/messageRepository'
import { findModelConfig } from '../storage/modelConfigRepository'
import { findProject } from '../storage/projectRepository'
import { findSession } from '../storage/sessionRepository'
import { prepareRunContext } from './contextService'
import { getEditPreviewSetting, planEditPreview } from './editPreviewService'
import { createShellRunner } from './shellService'
import { getMcpToolDefinitions } from './mcpService'
import { createTaskRunner } from './taskService'
import { createWebSearchRunner } from './webService'
import { beginCheckpoint, captureFile, finishCheckpoint, noteOpaque } from './snapshotService'
import { invalidateWorkspaceIndex } from './workspaceService'
import { captureMemoryFromTurn } from './memoryService'
import { cancelPermissionsForRun, createPermissionGate, getSessionMode, PLAN_MODE_NOTE } from './permissionService'
import { cancelChoicesForRun, createChoiceGate } from './choiceService'
import { getPluginToolDefinitions } from './pluginRuntime'

/** 文本与思考增量的合并间隔，避免逐字触发高频 IPC 事件 */
const FLUSH_INTERVAL_MS = 40

/** 可能新增或改动文件的工具，它们的调用会让工作区文件索引过期 */
const WRITES_FILES = new Set(['write_file', 'edit_file', 'run_command'])

export interface AgentRunHandlers {
  onStream: (event: AgentStreamEvent) => void
  onPermission: (request: PermissionRequest) => void
  onChoice: (request: ChoiceRequest) => void
}

/** 正在跑的生成；记着会话，方便 runId 对不上时按会话兜底 */
const activeRuns = new Map<string, { controller: AbortController; sessionId: string }>()

/**
 * 中止生成。
 * 先按 runId 精确命中（若同时给了会话，还要求这轮属于该会话，避免误伤别的会话）；
 * 命不中——runId 过期、丢了、或压根没给——再按会话把还在跑的轮次停掉。
 * 之所以要兜底：界面里的 runId 有可能过期（比如切过会话、重试过），
 * 只认 runId 的话点了停止会匹配不到任何东西，表现就是「点了没反应」。
 */
export function abortAgentRun(input: { runId?: string; sessionId?: string }): number {
  if (input.runId) {
    const exact = activeRuns.get(input.runId)

    if (exact && (!input.sessionId || exact.sessionId === input.sessionId)) {
      exact.controller.abort()
      cancelPermissionsForRun(input.runId)
      cancelChoicesForRun(input.runId)
      return 1
    }
  }

  if (!input.sessionId) return 0

  let aborted = 0

  for (const [runId, run] of activeRuns) {
    if (run.sessionId !== input.sessionId) continue

    run.controller.abort()
    cancelPermissionsForRun(runId)
    cancelChoicesForRun(runId)
    aborted += 1
  }

  return aborted
}

/** 退出前终止所有在跑的生成 */
export function abortAllAgentRuns(): void {
  for (const runId of activeRuns.keys()) abortAgentRun({ runId })
  activeRuns.clear()
}

/** 启动一次生成，立刻返回 runId，实际过程在后台推进 */
export function startAgentRun(input: AgentRunInput, handlers: AgentRunHandlers): string {
  const runId = randomUUID()
  const controller = new AbortController()
  activeRuns.set(runId, { controller, sessionId: input.sessionId })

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

  // 新输入落库；重试时不重复写入同一条用户消息，检查点仍挂在被重试的那条上
  const userMessage = input.prompt
    ? appendMessage({ sessionId: session.id, role: 'user', content: input.prompt })
    : ([...listMessages(session.id)].reverse().find((item) => item.role === 'user') ?? null)

  const project = session.projectId ? findProject(session.projectId) : null

  // 这一轮的磁盘检查点：工具动手前把将被改写的文件留一份底
  const checkpoint = beginCheckpoint(session.id, userMessage?.id ?? null, project?.path ?? null)

  // 工具 schema 每轮都会发给模型，先建出来：压缩阈值与上下文用量都要把它算进去
  // 依赖宿主能力的工具（联网等）在没开对应能力时直接不注册，免得模型白试一次
  const web = createWebSearchRunner()
  const capabilities = new Set<string>(web ? ['web'] : [])
  const permissionMode = getSessionMode(session.id)
  // 计划模式才注册「给候选方案」的工具
  if (permissionMode === 'plan') capabilities.add('plan')
  const availableTools = [
    ...BUILTIN_TOOLS,
    ...getPluginToolDefinitions(),
    // 已连接的 MCP 工具走同一套注册表，因此权限、快照、子任务都自动一致
    ...getMcpToolDefinitions()
  ]
    .filter((tool) => !tool.capability || capabilities.has(tool.capability))
    // 计划模式只给只读工具：模型调不到写与执行，子智能体拿的也是这一份
    .filter((tool) => permissionMode !== 'plan' || tool.risk === 'read')
  const tools = createToolRegistry(availableTools)

  // 子智能体跟主对话用同一个模型
  const taskConfig = session.modelConfigId ? findModelConfig(session.modelConfigId) : null
  const taskProvider = taskConfig
    ? { providerId: taskConfig.providerId, baseUrl: taskConfig.baseUrl, apiKey: taskConfig.apiKey }
    : null
  const taskModel = taskConfig
    ? (session.model ?? taskConfig.model ?? taskConfig.models[0] ?? null)
    : null

  // 组装这一轮要发送的上下文：历史过长时先压缩，项目记忆与本轮技能一并注入。
  // 压缩只影响这次发送的内容，库里存的消息保持原样。
  const toolTokens = estimateTokens(JSON.stringify(tools.specs))
  const context = await prepareRunContext({
    sessionId: session.id,
    skillIds: input.skillIds,
    signal: controller.signal,
    toolTokens
  })

  // 自动压缩过就告诉用户一声：连续多次压缩会降低准确度，得让他知道
  if (context.compacted) {
    emit({
      runId,
      sessionId: session.id,
      type: 'compaction',
      compressedCount: context.compressedCount
    })
  }

  const messages: ChatMessage[] = [
    {
      role: 'system',
      // 计划模式只给只读工具，再明确说一句「先给方案」，免得它反复试探
      content:
        permissionMode === 'plan'
          ? `${context.systemPrompt}\n\n${PLAN_MODE_NOTE}`
          : context.systemPrompt
    },
    ...context.chatMessages
  ]

  const provider = createProvider({
    providerId: modelConfig.providerId,
    baseUrl: modelConfig.baseUrl,
    apiKey: modelConfig.apiKey
  })

  const gate = createPermissionGate(runId, handlers.onPermission)
  const choiceGate = createChoiceGate(handlers.onChoice)
  const toolContext: ToolContext = {
    workspaceRoot: project?.path ?? null,
    signal: controller.signal,
    // 按项目根读一次 .gitignore，工具侧据此跳过被忽略的内容
    ignore: await loadIgnoreMatcher(project?.path ?? null),
    // 常驻进程按会话持有，跨轮次复用同一批进程与工作目录
    shell: createShellRunner(session.id, project?.path ?? null),
    web,
    // 计划模式下请用户挑方案；其他模式没有这个工具，不会走到这里
    requestChoice: (prompt) => choiceGate.request({ runId, sessionId: session.id, prompt }),
    beforeTool: async (call, risk) => {
      if (risk === 'read') return

      // 能定位到单个文件的写操作才留底；命令类无法预知会改什么，如实记下来
      let args: unknown = {}
      let target: string | null = null
      try {
        args = call.arguments.trim() ? JSON.parse(call.arguments) : {}
        const candidate = (args as { path?: unknown }).path
        if (typeof candidate === 'string' && candidate) {
          target = resolveToolPath(candidate, project?.path ?? null)
        }
      } catch {
        // 参数不是合法 JSON，交给工具自己报错
      }

      if (target) {
        await captureFile(checkpoint, target)
        return
      }

      const definition = tools.get(call.name)
      noteOpaque(checkpoint, `无法自动还原：${definition?.summarize(args) ?? call.name}`)
    },
    requestPermission: async (prompt) => {
      let args: unknown = {}
      try {
        args = prompt.call.arguments.trim() ? JSON.parse(prompt.call.arguments) : {}
      } catch {
        // 参数不是合法 JSON，交给工具自己报错
      }

      const definition = tools.get(prompt.call.name)

      // 「编辑前预览」只在请求审批下有地方显示：其他模式直接执行，没有框可以逐块选
      const preview =
        getEditPreviewSetting().enabled && getSessionMode(session.id) === 'ask'
          ? await planEditPreview(prompt.call, project?.path ?? null)
          : null

      if (preview) {
        const { absolutePath, applyPartial } = preview
        // 部分接受同样是磁盘改动，先留底，回退才有依据
        preview.applyPartial = async (accepted) => {
          await captureFile(checkpoint, absolutePath)
          return applyPartial(accepted)
        }
      }

      return gate.request(
        {
          sessionId: session.id,
          call: prompt.call,
          risk: prompt.risk,
          summary: prompt.summary
        },
        {
          preview,
          // 范围由工具自己声明；声明不了就只提供「整个工具允许」
          grant: definition?.grantScope?.(args, project?.path ?? null) ?? null
        }
      )
    }
  }

  // 子智能体继承本轮上下文（同一套确认闸门、常驻进程与联网能力），只是不能再往下派发
  toolContext.task = createTaskRunner({
    providerConfig: taskProvider,
    model: taskModel,
    definitions: availableTools,
    context: () => toolContext
  })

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
    toolContext,
    // 一轮里工具输出可能把上下文顶到触发线；到了就停在这里，
    // 让用户的下一条消息先触发压缩，避免请求超出窗口被拒
    shouldStop: (running) => {
      const used = estimateMessagesTokens(running) + toolTokens
      if (used <= context.limitTokens) return null
      return `上下文已接近上限（约 ${Math.round(used / 1000)}k / ${Math.round(
        context.limitTokens / 1000
      )}k tokens），已暂停继续调用工具；发送新消息后会先压缩再继续`
    }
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
        // 可能改动磁盘的工具会让文件索引过期，交给下一次 @ 查询惰性重建
        if (WRITES_FILES.has(event.call.name)) invalidateWorkspaceIndex(project?.path ?? null)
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
          usage: event.usage,
          // 计划模式下产出的内容在界面上用方案卡呈现
          planMode: permissionMode === 'plan'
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

  // 无论这一轮是正常结束、报错还是被中断，检查点都要落盘
  await finishCheckpoint(checkpoint)

  if (controller.signal.aborted) {
    // 中断时保留已经生成的内容，避免用户白等
    const message = pendingContent
      ? appendMessage({
          sessionId: session.id,
          role: 'assistant',
          content: pendingContent,
          reasoning: pendingReasoning || null,
          usage: null,
          planMode: permissionMode === 'plan'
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

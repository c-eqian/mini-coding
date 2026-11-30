import { create } from 'zustand'
import type {
  AgentStreamEvent,
  ChoiceRequest,
  Message,
  PermissionDecision,
  PermissionMode,
  PermissionRequest,
  Session,
  SnapshotView
} from '@mini-coding/shared'
import { useContextStore, refreshContextUsage } from '@renderer/stores/context'

export type ToolCallStatus = 'running' | 'awaiting-permission' | 'success' | 'error' | 'denied'

/** 一次工具调用在界面上的进行状态 */
export interface ToolCallProgress {
  callId: string
  name: string
  /** 模型给出的原始参数 JSON */
  arguments: string
  status: ToolCallStatus
  output: string
}

/** 正在生成中的回答，逐字累积 */
interface Draft {
  runId: string
  /** 本轮开始时间，界面据此显示已用时 */
  startedAt: number
  content: string
  reasoning: string
  /** 本轮依次发起的工具调用，具体状态在 toolProgress 里 */
  callIds: string[]
  /** 生成失败时的原因；有值表示这一轮没有产出结果 */
  error: string | null
}

interface ChatState {
  sessionId: string | null
  /** 当前会话所属项目；没有会话或未归档时为 null */
  projectId: string | null
  sessionTitle: string | null
  /** 当前使用的模型连接 */
  modelConfigId: string | null
  /** 当前使用的具体模型 */
  model: string | null
  messages: Message[]
  draft: Draft | null
  /**
   * callId -> 实时状态。
   * 独立于 draft 而存在：每轮结束时 draft 会重置，但工具卡片还要继续反映进度。
   */
  toolProgress: Record<string, ToolCallProgress>
  /** 等待用户确认的工具调用 */
  permission: PermissionRequest | null
  /** 计划模式下等用户挑方案的请求；一次只呈现一个，其余排队 */
  choice: ChoiceRequest | null
  /** 还没轮到的选择请求，答完当前这个自动接上下一个 */
  choiceQueue: ChoiceRequest[]
  /** 本会话的权限模式，生成过程中也能切，切完立刻生效 */
  permissionMode: PermissionMode
  /** 通用里配的「新会话默认模式」，没有会话时界面显示它 */
  defaultPermissionMode: PermissionMode
  /** 与错误无关的轻提示，例如跑满了工具调用步数 */
  notice: string | null
  /** 当前会话的磁盘检查点，界面据此在消息上挂回退入口 */
  checkpoints: SnapshotView[]
  loading: boolean
  init: () => Promise<void>
  /** 切换到指定会话；传 null 表示当前没有会话 */
  openSession: (session: Session | null) => Promise<void>
  /** 重新拉一次当前会话的磁盘检查点 */
  loadCheckpoints: () => Promise<void>
  /** 回退某个回合的磁盘改动 */
  rollbackCheckpoint: (turnId: string) => Promise<void>
  setSessionTitle: (title: string) => void
  /** 切换当前模型，若已有会话则一并记住 */
  setModel: (modelConfigId: string, model: string) => Promise<void>
  setPermissionMode: (mode: PermissionMode) => Promise<void>
  send: (prompt: string, skillIds?: string[]) => Promise<void>
  /** 复用历史里最后一条用户消息重新生成 */
  retry: () => Promise<void>
  stop: () => Promise<void>
  /** 回传确认结果；逐块接受时带上选中的块，授权时带上放开的范围 */
  respondPermission: (
    decision: PermissionDecision,
    options?: { acceptedHunks?: number[]; scopeKey?: string }
  ) => Promise<void>
  respondChoice: (index: number | null) => Promise<void>
  /** 从某条消息回退，之后的内容隐藏 */
  rewind: (messageId: string) => Promise<void>
  /** 取消回退，恢复被隐藏的内容 */
  restore: () => Promise<void>
  dismissError: () => void
  dismissNotice: () => void
}

function createDraft(): Draft {
  return {
    runId: '',
    startedAt: Date.now(),
    content: '',
    reasoning: '',
    callIds: [],
    error: null
  }
}

let unsubscribe: (() => void) | null = null

/**
 * 本地占位消息的 id 前缀。
 * 这类消息只是先把用户刚发的话显示出来，主进程落库后才换成真实记录；
 * 它们不能作为回退点，因为主进程按这个 id 在库里找不到。
 */
export const LOCAL_MESSAGE_PREFIX = 'local-'

/** 本地占位消息，等主进程落库后用真实数据整体替换 */
function createLocalMessage(sessionId: string, content: string): Message {
  return {
    id: `${LOCAL_MESSAGE_PREFIX}${Date.now()}`,
    sessionId,
    role: 'user',
    content,
    reasoning: null,
    toolCalls: null,
    toolCallId: null,
    toolStatus: null,
    usage: null,
    planMode: false,
    hidden: false,
    createdAt: Date.now()
  }
}

/** 合并某次工具调用的进度，缺省字段从已有状态或模型给的信息补齐 */
function mergeProgress(
  progress: Record<string, ToolCallProgress>,
  patch: Partial<ToolCallProgress> & { callId: string }
): Record<string, ToolCallProgress> {
  const current = progress[patch.callId]

  return {
    ...progress,
    [patch.callId]: {
      callId: patch.callId,
      name: patch.name ?? current?.name ?? '',
      arguments: patch.arguments ?? current?.arguments ?? '',
      status: patch.status ?? current?.status ?? 'running',
      output: patch.output ?? current?.output ?? ''
    }
  }
}

export const useChatStore = create<ChatState>((set, get) => ({
  sessionId: null,
  projectId: null,
  sessionTitle: null,
  modelConfigId: null,
  model: null,
  messages: [],
  draft: null,
  toolProgress: {},
  permission: null,
  choice: null,
  choiceQueue: [],
  permissionMode: 'ask',
  defaultPermissionMode: 'ask',
  notice: null,
  checkpoints: [],
  loading: false,

  async init() {
    if (unsubscribe) return

    const offStream = window.api.agent.onEvent((event) => {
      void handleStreamEvent(event)
    })
    const offPermission = window.api.permission.onRequest((request) => {
      useChatStore.setState({
        permission: request,
        toolProgress: mergeProgress(useChatStore.getState().toolProgress, {
          callId: request.call.id,
          name: request.call.name,
          arguments: request.call.arguments,
          status: 'awaiting-permission'
        })
      })
    })
    const offCancelled = window.api.permission.onCancelled(({ requestId }) => {
      // 宿主按新权限把这一条自动放行了，框就不该继续留在屏幕上
      const current = useChatStore.getState().permission
      if (current && current.requestId === requestId) useChatStore.setState({ permission: null })
    })
    const offChoice = window.api.choice.onRequest((request) => {
      // 同一轮里可能连续问好几件事：先来的显示，后来的排队，避免互相覆盖
      const current = useChatStore.getState().choice
      if (!current) {
        useChatStore.setState({ choice: request })
        return
      }
      useChatStore.setState((state) => ({ choiceQueue: [...state.choiceQueue, request] }))
    })
    const offChoiceCancelled = window.api.choice.onCancelled(({ requestId }) => {
      useChatStore.setState((state) => {
        if (state.choice?.requestId === requestId) {
          // 当前这个被取消，队列里的顶上
          const [next, ...rest] = state.choiceQueue
          return { choice: next ?? null, choiceQueue: rest }
        }
        return { choiceQueue: state.choiceQueue.filter((item) => item.requestId !== requestId) }
      })
    })
    unsubscribe = () => {
      offStream()
      offPermission()
      offCancelled()
      offChoice()
      offChoiceCancelled()
    }

    // 没有会话时界面也要显示一个默认模式，趁启动读一次
    void window.api.permission.get().then((setting) => {
      useChatStore.setState({ defaultPermissionMode: setting.defaultMode })
    })
  },

  async openSession(session) {
    // 切换会话时把还在跑的生成停掉，避免事件落到别的会话上
    const draft = get().draft
    if (draft) {
      await window.api.agent.abort({
        runId: draft.runId || undefined,
        sessionId: get().sessionId ?? undefined
      })
    }

    if (!session) {
      set({
        sessionId: null,
        projectId: null,
        sessionTitle: null,
        messages: [],
        draft: null,
        permission: null,
        choice: null,
        choiceQueue: [],
        toolProgress: {},
        checkpoints: []
      })
      useContextStore.getState().clear()
      return
    }

    set({ loading: true })
    try {
      const messages = await window.api.message.list(session.id)
      set({
        sessionId: session.id,
        projectId: session.projectId ?? null,
        sessionTitle: session.title,
        modelConfigId: session.modelConfigId ?? get().modelConfigId,
        model: session.model ?? get().model,
        // 老会话没存过模式，按通用里的默认值显示
        permissionMode: session.permissionMode ?? get().defaultPermissionMode,
        messages,
        draft: null,
        permission: null,
        choice: null,
        choiceQueue: [],
        toolProgress: {}
      })
      refreshContextUsage(session.id)
      await get().loadCheckpoints()
    } finally {
      set({ loading: false })
    }
  },

  async loadCheckpoints() {
    const sessionId = get().sessionId
    if (!sessionId) {
      set({ checkpoints: [] })
      return
    }

    try {
      set({ checkpoints: await window.api.snapshot.list(sessionId) })
    } catch {
      // 读不到检查点不该影响对话
    }
  },

  async rollbackCheckpoint(turnId) {
    const sessionId = get().sessionId
    if (!sessionId) return

    const result = await window.api.snapshot.rollback({ sessionId, turnId })
    set({ notice: result.message })
    await get().loadCheckpoints()
  },

  setSessionTitle(title) {
    set({ sessionTitle: title })
  },

  async setModel(modelConfigId, model) {
    set({ modelConfigId, model })

    // 有会话时把选择记下来，重开应用还能接着用
    const sessionId = get().sessionId
    if (sessionId) await window.api.session.setModel({ id: sessionId, modelConfigId, model })
  },

  async setPermissionMode(mode) {
    // 先生效再落库：生成中切换要马上起作用，不必等 IPC 回来
    set({ permissionMode: mode })

    const sessionId = get().sessionId
    if (sessionId) await window.api.session.setPermissionMode({ id: sessionId, mode })
  },

  async send(prompt, skillIds = []) {
    const content = prompt.trim()
    const sessionId = get().sessionId
    if (!content || !sessionId || get().draft) return

    const { modelConfigId, model } = get()

    set({
      messages: [...get().messages, createLocalMessage(sessionId, content)],
      draft: createDraft(),
      notice: null,
      toolProgress: {}
    })

    const { runId } = await window.api.agent.run({
      sessionId,
      prompt: content,
      modelConfigId,
      model,
      skillIds
    })

    const draft = get().draft
    if (draft) set({ draft: { ...draft, runId } })
  },

  async retry() {
    const sessionId = get().sessionId
    if (!sessionId || get().draft) return

    // 不带 prompt，让主进程复用已落库的最后一条用户消息
    set({ draft: createDraft(), notice: null, toolProgress: {} })

    const { modelConfigId, model } = get()
    const { runId } = await window.api.agent.run({
      sessionId,
      modelConfigId,
      model
    })

    const draft = get().draft
    if (draft) set({ draft: { ...draft, runId } })
  },

  async stop() {
    const { draft, sessionId } = get()
    if (!draft) return

    // 同时给 runId 与会话：runId 过期时按会话兜底，不会点了没反应
    set({ notice: '已请求停止生成' })

    try {
      const aborted = await window.api.agent.abort({
        // 草稿里的 runId 可能是空串（还没拿到真实 id），这里转成 undefined 交给会话兜底
        runId: draft.runId || undefined,
        sessionId: sessionId ?? undefined
      })

      // 一轮都没中止，说明它早就结束了——把残留的生成状态收掉，别一直显示「生成中」
      if (aborted === 0) {
        const messages = await window.api.message.list(sessionId ?? '')
        useChatStore.setState({
          messages,
          draft: null,
          permission: null,
          choice: null,
          choiceQueue: [],
          toolProgress: {}
        })
      }
    } catch (error) {
      set({ notice: `停止失败：${error instanceof Error ? error.message : String(error)}` })
    }
  },

  async respondPermission(decision, options) {
    const request = get().permission
    if (!request) return

    set({ permission: null })
    await window.api.permission.respond({
      requestId: request.requestId,
      decision,
      ...options
    })
  },

  async respondChoice(index) {
    const request = get().choice
    if (!request) return

    // 答完立刻接上排队的下一个；最后一个答完才真正清空
    const [next, ...rest] = get().choiceQueue
    set({ choice: next ?? null, choiceQueue: rest })

    await window.api.choice.respond({ requestId: request.requestId, index })
  },

  async rewind(messageId) {
    const sessionId = get().sessionId
    if (!sessionId) return

    // 还没落库的占位消息不能回退，交给主进程只会得到「找不到消息」
    if (messageId.startsWith(LOCAL_MESSAGE_PREFIX)) return

    // 回退只隐藏消息，库里还在，随时可以恢复
    set({ messages: await window.api.session.rewind(sessionId, messageId), toolProgress: {} })
  },

  async restore() {
    const sessionId = get().sessionId
    if (!sessionId) return

    set({ messages: await window.api.session.restore(sessionId), toolProgress: {} })
  },

  dismissError() {
    if (get().draft?.error) set({ draft: null })
  },

  dismissNotice() {
    if (get().notice) set({ notice: null })
  }
}))

/** 把增量事件合并进当前草稿，一轮结束后用库里的数据整体刷新消息列表 */
async function handleStreamEvent(event: AgentStreamEvent): Promise<void> {
  const state = useChatStore.getState()
  if (event.sessionId !== state.sessionId) return

  const draft = state.draft
  if (!draft) return

  switch (event.type) {
    case 'text':
      useChatStore.setState({ draft: { ...draft, content: draft.content + event.delta } })
      break

    case 'reasoning':
      useChatStore.setState({ draft: { ...draft, reasoning: draft.reasoning + event.delta } })
      break

    case 'tool_call':
      useChatStore.setState({
        draft: { ...draft, callIds: [...draft.callIds, event.call.id] },
        toolProgress: mergeProgress(state.toolProgress, {
          callId: event.call.id,
          name: event.call.name,
          arguments: event.call.arguments,
          status: 'running',
          output: ''
        })
      })
      break

    case 'tool_result':
      useChatStore.setState({
        toolProgress: mergeProgress(state.toolProgress, {
          callId: event.result.callId,
          name: event.result.name,
          status: event.result.status,
          output: event.result.output
        })
      })
      break

    case 'turn': {
      // 一轮助手输出已落库，重新取一遍消息并把草稿重置给下一轮；
      // toolProgress 继续保留，正在等待确认的卡片才不会退回「执行中」
      const messages = await window.api.message.list(event.sessionId)
      useChatStore.setState({ messages, draft: createDraft() })
      refreshContextUsage(event.sessionId)
      break
    }

    case 'done':
    case 'aborted': {
      const messages = await window.api.message.list(event.sessionId)
      // 运行结束后以落库的状态为准
      useChatStore.setState({ messages, draft: null, permission: null, toolProgress: {} })
      refreshContextUsage(event.sessionId)
      // 这一轮的检查点是在主进程收尾时写下的，这时才拿得到
      void useChatStore.getState().loadCheckpoints()
      break
    }

    case 'capped':
      // 不是失败：内容已经保留，只是不再继续调用工具
      useChatStore.setState({ notice: event.message })
      break

    case 'compaction':
      // 自动压缩提示
      useChatStore.setState({
        notice: `上下文已自动压缩（压缩 ${event.compressedCount} 条），连续多次压缩可能降低准确度`
      })
      refreshContextUsage(event.sessionId)
      break

    case 'error': {
      // 用户消息在主进程已经落库了，这里重新拉一次把本地占位换成真实记录，
      // 否则它一直带着假 id，回退时会因为找不到消息而报错
      const messages = await window.api.message.list(event.sessionId)
      useChatStore.setState({
        messages,
        draft: { ...draft, error: event.message },
        permission: null,
        toolProgress: {}
      })
      refreshContextUsage(event.sessionId)
      break
    }

    default:
      break
  }
}

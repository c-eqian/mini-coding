import { contextBridge, ipcRenderer } from 'electron'
import {
  IpcChannels,
  type AgentAbortInput,
  type AgentRunInput,
  type AgentStreamEvent,
  type AppendMessageInput,
  type AppearanceSettings,
  type AttachmentSaveBytesInput,
  type CreateProjectInput,
  type CreateSessionInput,
  type CompactionSettings,
  type EditPreviewSetting,
  type McpSettings,
  type DataDirChooseInput,
  type UpdateState,
  type WebToolsSetting,
  type GitDiffInput,
  type GitSyncAction,
  type IpcEventChannel,
  type IpcEventPayload,
  type IpcInvokeChannel,
  type IpcRequest,
  type IpcResponse,
  type ListModelConfigInput,
  type ListSessionInput,
  type MemoryEnabledInput,
  type MemorySaveInput,
  type PermissionRequest,
  type PermissionRespondInput,
  type PermissionSetting,
  type ChoiceRequest,
  type ChoiceRespondInput,
  type PreviewFileInput,
  type PreviewHtmlInput,
  type QuickSettings,
  type QuickSubmitInput,
  type RunPluginCommandInput,
  type SaveModelConfigInput,
  type SetPluginEnabledInput,
  type SetSessionModelInput,
  type SetSessionPermissionModeInput,
  type SetSkillEnabledInput,
  type SkillIdInput,
  type SkillListInput,
  type SnapshotRollbackInput,
  type TestModelConfigInput,
  type UsageExportInput,
  type WorkspaceListInput,
  type WorkspaceSearchInput
} from '@mini-coding/shared'

/** 调用主进程的请求 / 响应通道 */
function invoke<C extends IpcInvokeChannel>(
  channel: C,
  request: IpcRequest<C>
): Promise<IpcResponse<C>> {
  return ipcRenderer.invoke(channel, request)
}

/** 订阅主进程推送的事件，返回取消订阅函数 */
function subscribe<C extends IpcEventChannel>(
  channel: C,
  listener: (payload: IpcEventPayload<C>) => void
): () => void {
  const handler = (_event: unknown, payload: IpcEventPayload<C>): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.off(channel, handler)
  }
}

/**
 * 暴露给渲染进程的受控 API。
 * 只开放白名单通道，渲染进程拿不到 Node 能力。
 */
const api = {
  window: {
    minimize: (): void => ipcRenderer.send(IpcChannels.windowMinimize),
    toggleMaximize: (): void => ipcRenderer.send(IpcChannels.windowToggleMaximize),
    close: (): void => ipcRenderer.send(IpcChannels.windowClose),
    isMaximized: (): Promise<boolean> => invoke(IpcChannels.windowIsMaximized, undefined),
    /** 订阅最大化状态变化，返回取消订阅函数 */
    onMaximizedChanged: (listener: (maximized: boolean) => void): (() => void) =>
      subscribe(IpcChannels.windowMaximizedChanged, listener)
  },

  project: {
    list: () => invoke(IpcChannels.projectList, undefined),
    /** 弹出系统目录选择框，取消时返回 null */
    pick: () => invoke(IpcChannels.projectPick, undefined),
    create: (input: CreateProjectInput) => invoke(IpcChannels.projectCreate, input),
    remove: (id: string) => invoke(IpcChannels.projectRemove, { id })
  },

  session: {
    list: (input: ListSessionInput = {}) => invoke(IpcChannels.sessionList, input),
    create: (input: CreateSessionInput = {}) => invoke(IpcChannels.sessionCreate, input),
    rename: (id: string, title: string) => invoke(IpcChannels.sessionRename, { id, title }),
    setModel: (input: SetSessionModelInput) => invoke(IpcChannels.sessionSetModel, input),
    /** 会话的权限模式，生成过程中随时可切 */
    setPermissionMode: (input: SetSessionPermissionModeInput) =>
      invoke(IpcChannels.sessionSetPermissionMode, input),
    remove: (id: string) => invoke(IpcChannels.sessionRemove, { id }),
    /** 从某条消息回退，之后的消息被隐藏 */
    rewind: (sessionId: string, messageId: string) =>
      invoke(IpcChannels.sessionRewind, { sessionId, messageId }),
    /** 取消回退，重新显示被隐藏的消息 */
    restore: (sessionId: string) => invoke(IpcChannels.sessionRestore, { sessionId })
  },

  message: {
    list: (sessionId: string) => invoke(IpcChannels.messageList, { sessionId }),
    append: (input: AppendMessageInput) => invoke(IpcChannels.messageAppend, input)
  },

  agent: {
    run: (input: AgentRunInput) => invoke(IpcChannels.agentRun, input),
    abort: (input: AgentAbortInput) => invoke(IpcChannels.agentAbort, input),
    /** 订阅生成过程中的增量事件，返回取消订阅函数 */
    onEvent: (listener: (event: AgentStreamEvent) => void): (() => void) =>
      subscribe(IpcChannels.agentEvent, listener)
  },

  permission: {
    respond: (input: PermissionRespondInput) => invoke(IpcChannels.permissionRespond, input),
    /** 订阅工具确认请求，返回取消订阅函数 */
    onRequest: (listener: (request: PermissionRequest) => void): (() => void) =>
      subscribe(IpcChannels.permissionRequest, listener),
    /** 宿主按新权限自动放行了某个确认，界面据此收框 */
    onCancelled: (listener: (payload: { requestId: string }) => void): (() => void) =>
      subscribe(IpcChannels.permissionCancelled, listener),
    /** 新会话默认使用的权限模式 */
    get: () => invoke(IpcChannels.permissionGet, undefined),
    save: (input: PermissionSetting) => invoke(IpcChannels.permissionSave, input)
  },

  choice: {
    respond: (input: ChoiceRespondInput) => invoke(IpcChannels.choiceRespond, input),
    /** 计划模式下模型请用户挑方案 */
    onRequest: (listener: (request: ChoiceRequest) => void): (() => void) =>
      subscribe(IpcChannels.choiceRequest, listener),
    /** 待选的方案被取消（中断、切出计划模式） */
    onCancelled: (listener: (payload: { requestId: string }) => void): (() => void) =>
      subscribe(IpcChannels.choiceCancelled, listener)
  },

  file: {
    /** 读取文件并按类型归类，供预览面板展示 */
    preview: (input: PreviewFileInput) => invoke(IpcChannels.filePreview, input),
    /** 直接预览一段 HTML：存进数据目录的预览缓存，返回该文件路径 */
    previewHtml: (input: PreviewHtmlInput) => invoke(IpcChannels.filePreviewHtml, input),
    /** 选一个本地文件，只回传路径；取消时返回 null */
    pick: () => invoke(IpcChannels.filePick, undefined)
  },

  workspace: {
    searchEntries: (input: WorkspaceSearchInput) =>
      invoke(IpcChannels.workspaceSearchEntries, input),
    listEntries: (input: WorkspaceListInput) =>
      invoke(IpcChannels.workspaceListEntries, input)
  },

  snapshot: {
    list: (sessionId: string) => invoke(IpcChannels.snapshotList, { sessionId }),
    rollback: (input: SnapshotRollbackInput) => invoke(IpcChannels.snapshotRollback, input)
  },

  editPreview: {
    get: () => invoke(IpcChannels.editPreviewGet, undefined),
    save: (input: EditPreviewSetting) => invoke(IpcChannels.editPreviewSave, input)
  },

  web: {
    get: () => invoke(IpcChannels.webGet, undefined),
    save: (input: WebToolsSetting) => invoke(IpcChannels.webSave, input)
  },

  attachment: {
    /** 把选中的图片存进附件目录，返回可直接插进输入框的 markdown */
    save: (input: { sessionId: string; path: string }) => invoke(IpcChannels.attachmentSave, input),
    /** 粘贴来源：图片在内存里，没有文件路径 */
    saveBytes: (input: AttachmentSaveBytesInput) =>
      invoke(IpcChannels.attachmentSaveBytes, input),
    /** 把消息里的附件引用换成可显示的地址；读不到时为 null */
    read: (ref: string) => invoke(IpcChannels.attachmentRead, { ref })
  },

  mcp: {
    get: () => invoke(IpcChannels.mcpGet, undefined),
    save: (input: McpSettings) => invoke(IpcChannels.mcpSave, input),
    reload: () => invoke(IpcChannels.mcpReload, undefined)
  },

  update: {
    /** 取当前状态，同时让主进程记住这个窗口，后续变化直接推过来 */
    get: () => invoke(IpcChannels.updateGet, undefined),
    check: () => invoke(IpcChannels.updateCheck, undefined),
    download: () => invoke(IpcChannels.updateDownload, undefined),
    install: () => invoke(IpcChannels.updateInstall, undefined),
    onState: (listener: (state: UpdateState) => void): (() => void) =>
      subscribe(IpcChannels.updateState, listener)
  },

  dataDir: {
    get: () => invoke(IpcChannels.dataDirGet, undefined),
    /** 不传 directory 时弹出系统目录选择框 */
    choose: (input: DataDirChooseInput) => invoke(IpcChannels.dataDirChoose, input),
    reset: () => invoke(IpcChannels.dataDirReset, undefined)
  },

  clipboard: {
    /** 走主进程写剪贴板 */
    write: (text: string): void => ipcRenderer.send(IpcChannels.clipboardWrite, text)
  },

  app: {
    info: () => invoke(IpcChannels.appInfo, undefined),
    /** 在系统文件管理器里打开用户数据目录 */
    revealData: () => invoke(IpcChannels.appRevealData, undefined)
  },

  modelConfig: {
    list: () => invoke(IpcChannels.modelConfigList, undefined),
    save: (input: SaveModelConfigInput) => invoke(IpcChannels.modelConfigSave, input),
    remove: (id: string) => invoke(IpcChannels.modelConfigRemove, { id }),
    test: (input: TestModelConfigInput) => invoke(IpcChannels.modelConfigTest, input),
    /** 按当前地址尝试拉取可用模型清单 */
    listModels: (input: ListModelConfigInput) =>
      invoke(IpcChannels.modelConfigListModels, input),
    providers: () => invoke(IpcChannels.modelProviderList, undefined)
  },

  theme: {
    list: () => invoke(IpcChannels.themeList, undefined),
    /** 弹出文件选择框导入主题包，取消时返回 null */
    import: () => invoke(IpcChannels.themeImport, undefined),
    remove: (id: string) => invoke(IpcChannels.themeRemove, { id })
  },

  appearance: {
    get: () => invoke(IpcChannels.appearanceGet, undefined),
    save: (input: AppearanceSettings) => invoke(IpcChannels.appearanceSave, input),
    /** 弹出文件选择框更换背景图 */
    pickBackground: () => invoke(IpcChannels.appearancePickBackground, undefined),
    clearBackground: () => invoke(IpcChannels.appearanceClearBackground, undefined)
  },

  skill: {
    list: (input: SkillListInput) => invoke(IpcChannels.skillList, input),
    /** 弹出目录选择框导入技能，取消时返回 null */
    import: () => invoke(IpcChannels.skillImport, undefined),
    remove: (input: SkillIdInput) => invoke(IpcChannels.skillRemove, input),
    setEnabled: (input: SetSkillEnabledInput) => invoke(IpcChannels.skillSetEnabled, input),
    /** 在系统文件管理器里打开技能目录 */
    reveal: (input: SkillIdInput) => invoke(IpcChannels.skillReveal, input),
    /** 弹出文件选择框导入技能压缩包，取消时返回 null */
    importZip: () => invoke(IpcChannels.skillImportZip, undefined),
    /** 补回被删掉的内置技能，返回补回的数量 */
    restoreBuiltin: () => invoke(IpcChannels.skillRestoreBuiltin, undefined)
  },

  plugin: {
    list: () => invoke(IpcChannels.pluginList, undefined),
    /** 弹出文件选择框导入插件，取消时返回 null */
    import: () => invoke(IpcChannels.pluginImport, undefined),
    remove: (id: string) => invoke(IpcChannels.pluginRemove, { id }),
    setEnabled: (input: SetPluginEnabledInput) => invoke(IpcChannels.pluginSetEnabled, input),
    /** 在系统文件管理器里定位插件文件 */
    reveal: (id: string) => invoke(IpcChannels.pluginReveal, { id }),
    /** 执行插件注册的 `/` 命令 */
    runCommand: (input: RunPluginCommandInput) => invoke(IpcChannels.pluginRunCommand, input),
    /** 补回被删掉的内置插件，返回补回的数量 */
    restoreBuiltin: () => invoke(IpcChannels.pluginRestoreBuiltin, undefined)
  },

  git: {
    /** 读取仓库概况；不是仓库时返回带说明的结果而不是抛错 */
    status: (projectPath: string) => invoke(IpcChannels.gitStatus, { projectPath }),
    stage: (projectPath: string, paths: string[]) =>
      invoke(IpcChannels.gitStage, { projectPath, paths }),
    unstage: (projectPath: string, paths: string[]) =>
      invoke(IpcChannels.gitUnstage, { projectPath, paths }),
    diff: (input: GitDiffInput) => invoke(IpcChannels.gitDiff, input),
    commit: (projectPath: string, message: string) =>
      invoke(IpcChannels.gitCommit, { projectPath, message }),
    /** 丢弃改动不可撤销，调用前需要用户确认 */
    discard: (projectPath: string, paths: string[]) =>
      invoke(IpcChannels.gitDiscard, { projectPath, paths }),
    sync: (projectPath: string, action: GitSyncAction) =>
      invoke(IpcChannels.gitSync, { projectPath, action })
  },

  context: {
    /** 当前会话的上下文占用；技能正文会进系统提示，所以要把本轮选中的技能带上 */
    usage: (sessionId: string, skillIds: string[] = []) =>
      invoke(IpcChannels.contextUsage, { sessionId, skillIds })
  },

  compaction: {
    /** 读取压缩设置与当前会话的压缩情况；没有会话时只返回设置 */
    get: (sessionId: string | null, skillIds: string[] = []) =>
      invoke(IpcChannels.compactionGet, { sessionId, skillIds }),
    save: (input: CompactionSettings) => invoke(IpcChannels.compactionSave, input),
    /** 手动压缩一次，忽略阈值 */
    run: (sessionId: string) => invoke(IpcChannels.compactionRun, { sessionId })
  },

  memory: {
    get: (projectPath: string) => invoke(IpcChannels.memoryGet, { projectPath }),
    save: (input: MemorySaveInput) => invoke(IpcChannels.memorySave, input),
    setEnabled: (input: MemoryEnabledInput) => invoke(IpcChannels.memorySetEnabled, input),
    /** 在系统文件管理器里定位记忆文件 */
    reveal: (projectPath: string) => invoke(IpcChannels.memoryReveal, { projectPath })
  },

  usage: {
    summary: () => invoke(IpcChannels.usageSummary, undefined),
    /** 弹出保存对话框导出对话记录，取消时返回 null */
    export: (input: UsageExportInput) => invoke(IpcChannels.usageExport, input)
  },

  quick: {
    get: () => invoke(IpcChannels.quickGet, undefined),
    save: (input: QuickSettings) => invoke(IpcChannels.quickSave, input),
    /** 主动唤出迷你输入框，用于设置页的「试一下」 */
    show: () => invoke(IpcChannels.quickShow, undefined),
    submit: (input: QuickSubmitInput) => invoke(IpcChannels.quickSubmit, input),
    hide: () => invoke(IpcChannels.quickHide, undefined),
    /** 主窗口订阅转过来的输入，返回取消订阅函数 */
    onPrompt: (listener: (payload: { prompt: string }) => void): (() => void) =>
      subscribe(IpcChannels.quickSubmit, listener)
  }
}

export type MiniCodingApi = typeof api

contextBridge.exposeInMainWorld('api', api)

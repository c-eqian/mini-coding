import type {
  AgentAbortInput,
  AgentRunInput,
  AgentStreamEvent,
  AppInfo,
  AppearanceSettings,
  AppearanceView,
  AppendMessageInput,
  BackgroundPickResult,
  CreateProjectInput,
  CreateSessionInput,
  CompactionResult,
  EditPreviewSetting,
  WebToolsSetting,
  AttachmentSaveInput,
  AttachmentSaveBytesInput,
  AttachmentReadInput,
  AttachmentSaveResult,
  McpSettings,
  McpServerStatus,
  DataDirChooseInput,
  DataDirState,
  UpdateState,
  CompactionRunInput,
  CompactionSettings,
  CompactionState,
  CompactionStateInput,
  ContextUsage,
  ContextUsageInput,
  FilePreview,
  GitCommitInput,
  GitCommitResult,
  GitDiff,
  GitDiffInput,
  GitPathListInput,
  GitRepositoryState,
  GitStatusInput,
  GitSyncInput,
  GitSyncResult,
  IdInput,
  ListMessageInput,
  ListModelConfigInput,
  ListSessionInput,
  MemoryEnabledInput,
  MemoryInput,
  MemorySaveInput,
  MemoryView,
  Message,
  ModelConfigView,
  ModelListResult,
  PermissionRequest,
  PermissionRespondInput,
  PermissionSetting,
  ChoiceRequest,
  ChoiceRespondInput,
  PickedDirectory,
  PickedFile,
  PluginCommandResult,
  PluginIdInput,
  PluginImportResult,
  PluginView,
  Project,
  ProviderPreset,
  PreviewFileInput,
  PreviewHtmlInput,
  PreviewHtmlResult,
  QuickSettings,
  QuickState,
  QuickSubmitInput,
  RenameSessionInput,
  RestoreSessionInput,
  RewindSessionInput,
  RunPluginCommandInput,
  SaveModelConfigInput,
  Session,
  SetPluginEnabledInput,
  SetSessionModelInput,
  SetSessionPermissionModeInput,
  SetSkillEnabledInput,
  SkillIdInput,
  SkillImportResult,
  SkillListInput,
  SkillView,
  SnapshotListInput,
  SnapshotRollbackInput,
  SnapshotRollbackResult,
  SnapshotView,
  TestModelConfigInput,
  TestResult,
  ThemeImportResult,
  ThemeView,
  UsageExportInput,
  UsageExportResult,
  UsageSummary,
  WorkspaceEntry,
  WorkspaceListInput,
  WorkspaceSearchInput
} from './domain'

/**
 * IPC 通道名。
 * 集中定义在共享包中，保证主进程与渲染进程引用同一份常量，避免拼写漂移。
 * 命名约定：`领域:动作`。
 */
export const IpcChannels = {
  // 窗口控制（渲染进程 -> 主进程）
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',

  // 主进程 -> 渲染进程
  windowMaximizedChanged: 'window:maximized-changed',
  agentEvent: 'agent:event',
  permissionRequest: 'permission:request',
  /** 宿主按新的权限模式自动放行了某个确认，界面据此把确认框收掉 */
  permissionCancelled: 'permission:cancelled',
  /** 计划模式下模型请用户在候选方案里点一条 */
  choiceRequest: 'choice:request',
  /** 待选的候选方案被取消，比如中断或切出计划模式 */
  choiceCancelled: 'choice:cancelled',
  updateState: 'update:state',

  // Agent
  agentRun: 'agent:run',
  agentAbort: 'agent:abort',
  permissionRespond: 'permission:respond',
  choiceRespond: 'choice:respond',

  // 项目
  projectList: 'project:list',
  projectPick: 'project:pick',
  projectCreate: 'project:create',
  projectRemove: 'project:remove',

  // 会话
  sessionList: 'session:list',
  sessionCreate: 'session:create',
  sessionRename: 'session:rename',
  sessionSetModel: 'session:set-model',
  sessionSetPermissionMode: 'session:set-permission-mode',
  sessionRemove: 'session:remove',

  // 消息
  messageList: 'message:list',
  messageAppend: 'message:append',

  // 回退
  sessionRewind: 'session:rewind',
  sessionRestore: 'session:restore',

  // 上下文压缩
  compactionGet: 'compaction:get',
  compactionSave: 'compaction:save',
  compactionRun: 'compaction:run',

  // 上下文用量
  contextUsage: 'context:usage',

  // 工作区文件索引
  workspaceSearchEntries: 'workspace:search-entries',
  workspaceListEntries: 'workspace:list-entries',

  // 磁盘检查点
  snapshotList: 'snapshot:list',
  snapshotRollback: 'snapshot:rollback',

  // 编辑前预览
  editPreviewGet: 'edit-preview:get',
  editPreviewSave: 'edit-preview:save',

  // 权限模式（新会话的默认值）
  permissionGet: 'permission:get',
  permissionSave: 'permission:save',

  // 联网工具
  webGet: 'web-tools:get',
  webSave: 'web-tools:save',

  // 图片附件
  attachmentSave: 'attachment:save',
  // 从剪贴板等内存来源存图片
  attachmentSaveBytes: 'attachment:save-bytes',
  // 把消息里的附件引用换成可显示的地址
  attachmentRead: 'attachment:read',

  // MCP 服务器
  mcpGet: 'mcp:get',
  mcpSave: 'mcp:save',
  mcpReload: 'mcp:reload',

  // 更新
  updateGet: 'update:get',
  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateInstall: 'update:install',

  // 数据目录
  dataDirGet: 'data-dir:get',
  dataDirChoose: 'data-dir:choose',
  dataDirReset: 'data-dir:reset',

  // 记忆
  memoryGet: 'memory:get',
  memorySave: 'memory:save',
  memorySetEnabled: 'memory:set-enabled',
  memoryReveal: 'memory:reveal',

  // 用量与导出
  usageSummary: 'usage:summary',
  usageExport: 'usage:export',

  // 快捷弹窗
  quickGet: 'quick:get',
  quickSave: 'quick:save',
  quickShow: 'quick:show',
  quickSubmit: 'quick:submit',
  quickHide: 'quick:hide',

  // 文件预览
  filePreview: 'file:preview',
  // 直接预览一段 HTML：内容落在数据目录，不碰项目
  filePreviewHtml: 'file:preview-html',
  // 选一个本地文件，只回传路径（附件用）
  filePick: 'file:pick',

  // 剪贴板与关于页
  clipboardWrite: 'clipboard:write',
  appInfo: 'app:info',
  appRevealData: 'app:reveal-data',

  // 模型配置
  modelConfigList: 'model-config:list',
  modelConfigSave: 'model-config:save',
  modelConfigRemove: 'model-config:remove',
  modelConfigTest: 'model-config:test',
  modelConfigListModels: 'model-config:list-models',
  modelProviderList: 'model-provider:list',

  // 主题
  themeList: 'theme:list',
  themeImport: 'theme:import',
  themeRemove: 'theme:remove',

  // 外观
  appearanceGet: 'appearance:get',
  appearanceSave: 'appearance:save',
  appearancePickBackground: 'appearance:pick-background',
  appearanceClearBackground: 'appearance:clear-background',

  // 技能
  skillList: 'skill:list',
  skillImport: 'skill:import',
  skillRemove: 'skill:remove',
  skillSetEnabled: 'skill:set-enabled',
  skillReveal: 'skill:reveal',
  skillImportZip: 'skill:import-zip',
  skillRestoreBuiltin: 'skill:restore-builtin',

  // 插件
  pluginList: 'plugin:list',
  pluginImport: 'plugin:import',
  pluginRemove: 'plugin:remove',
  pluginSetEnabled: 'plugin:set-enabled',
  pluginReveal: 'plugin:reveal',
  pluginRunCommand: 'plugin:run-command',
  pluginRestoreBuiltin: 'plugin:restore-builtin',

  // Git
  gitStatus: 'git:status',
  gitStage: 'git:stage',
  gitUnstage: 'git:unstage',
  gitDiff: 'git:diff',
  gitCommit: 'git:commit',
  gitDiscard: 'git:discard',
  gitSync: 'git:sync'
} as const

/**
 * 请求 / 响应式通道（ipcRenderer.invoke 与 ipcMain.handle）。
 * 每项声明入参与返回值类型，两端据此获得类型约束。
 */
export interface IpcInvokeContract {
  [IpcChannels.windowIsMaximized]: { req: undefined; res: boolean }

  [IpcChannels.projectList]: { req: undefined; res: Project[] }
  [IpcChannels.projectPick]: { req: undefined; res: PickedDirectory | null }
  [IpcChannels.projectCreate]: { req: CreateProjectInput; res: Project }
  [IpcChannels.projectRemove]: { req: IdInput; res: void }

  [IpcChannels.sessionList]: { req: ListSessionInput; res: Session[] }
  [IpcChannels.sessionCreate]: { req: CreateSessionInput; res: Session }
  [IpcChannels.sessionRename]: { req: RenameSessionInput; res: Session }
  [IpcChannels.sessionSetModel]: { req: SetSessionModelInput; res: Session }
  [IpcChannels.sessionSetPermissionMode]: { req: SetSessionPermissionModeInput; res: Session }
  [IpcChannels.sessionRemove]: { req: IdInput; res: void }

  [IpcChannels.messageList]: { req: ListMessageInput; res: Message[] }
  [IpcChannels.messageAppend]: { req: AppendMessageInput; res: Message }

  // 回退后返回整份消息列表，界面据此整体刷新
  [IpcChannels.sessionRewind]: { req: RewindSessionInput; res: Message[] }
  [IpcChannels.sessionRestore]: { req: RestoreSessionInput; res: Message[] }

  [IpcChannels.compactionGet]: { req: CompactionStateInput; res: CompactionState }
  [IpcChannels.compactionSave]: { req: CompactionSettings; res: CompactionSettings }
  [IpcChannels.compactionRun]: { req: CompactionRunInput; res: CompactionResult }

  [IpcChannels.contextUsage]: { req: ContextUsageInput; res: ContextUsage }
  [IpcChannels.workspaceSearchEntries]: { req: WorkspaceSearchInput; res: WorkspaceEntry[] }
  [IpcChannels.workspaceListEntries]: { req: WorkspaceListInput; res: WorkspaceEntry[] }
  [IpcChannels.snapshotList]: { req: SnapshotListInput; res: SnapshotView[] }
  [IpcChannels.snapshotRollback]: { req: SnapshotRollbackInput; res: SnapshotRollbackResult }
  [IpcChannels.editPreviewGet]: { req: undefined; res: EditPreviewSetting }
  [IpcChannels.editPreviewSave]: { req: EditPreviewSetting; res: EditPreviewSetting }
  [IpcChannels.permissionGet]: { req: undefined; res: PermissionSetting }
  [IpcChannels.permissionSave]: { req: PermissionSetting; res: PermissionSetting }
  [IpcChannels.webGet]: { req: undefined; res: WebToolsSetting }
  [IpcChannels.webSave]: { req: WebToolsSetting; res: WebToolsSetting }
  [IpcChannels.attachmentSave]: { req: AttachmentSaveInput; res: AttachmentSaveResult }
  [IpcChannels.attachmentSaveBytes]: { req: AttachmentSaveBytesInput; res: AttachmentSaveResult }
  // 读不到时返回 null（文件被删、不是图片、路径越界都归到这一类）
  [IpcChannels.attachmentRead]: { req: AttachmentReadInput; res: string | null }
  [IpcChannels.mcpGet]: { req: undefined; res: McpSettings }
  [IpcChannels.mcpSave]: { req: McpSettings; res: McpServerStatus[] }
  [IpcChannels.mcpReload]: { req: undefined; res: McpServerStatus[] }
  [IpcChannels.updateGet]: { req: undefined; res: UpdateState }
  [IpcChannels.updateCheck]: { req: undefined; res: UpdateState }
  [IpcChannels.updateDownload]: { req: undefined; res: UpdateState }
  [IpcChannels.updateInstall]: { req: undefined; res: UpdateState }
  [IpcChannels.dataDirGet]: { req: undefined; res: DataDirState }
  [IpcChannels.dataDirChoose]: { req: DataDirChooseInput; res: DataDirState }
  [IpcChannels.dataDirReset]: { req: undefined; res: DataDirState }

  [IpcChannels.memoryGet]: { req: MemoryInput; res: MemoryView }
  [IpcChannels.memorySave]: { req: MemorySaveInput; res: MemoryView }
  [IpcChannels.memorySetEnabled]: { req: MemoryEnabledInput; res: MemoryView }
  [IpcChannels.memoryReveal]: { req: MemoryInput; res: void }

  [IpcChannels.usageSummary]: { req: undefined; res: UsageSummary }
  // 返回 null 表示用户在保存对话框里取消了
  [IpcChannels.usageExport]: { req: UsageExportInput; res: UsageExportResult | null }

  [IpcChannels.quickGet]: { req: undefined; res: QuickState }
  [IpcChannels.quickSave]: { req: QuickSettings; res: QuickState }
  // 供设置页「试一下」与验证用，走和快捷键同一条路径
  [IpcChannels.quickShow]: { req: undefined; res: void }
  [IpcChannels.quickSubmit]: { req: QuickSubmitInput; res: void }
  [IpcChannels.quickHide]: { req: undefined; res: void }

  [IpcChannels.filePreview]: { req: PreviewFileInput; res: FilePreview }
  [IpcChannels.filePreviewHtml]: { req: PreviewHtmlInput; res: PreviewHtmlResult }
  // 返回 null 表示在文件选择框里取消了
  [IpcChannels.filePick]: { req: undefined; res: PickedFile | null }

  [IpcChannels.appInfo]: { req: undefined; res: AppInfo }
  [IpcChannels.appRevealData]: { req: undefined; res: void }

  [IpcChannels.agentRun]: { req: AgentRunInput; res: { runId: string } }
  [IpcChannels.agentAbort]: { req: AgentAbortInput; res: number }
  [IpcChannels.permissionRespond]: { req: PermissionRespondInput; res: void }
  [IpcChannels.choiceRespond]: { req: ChoiceRespondInput; res: void }

  [IpcChannels.modelConfigList]: { req: undefined; res: ModelConfigView[] }
  [IpcChannels.modelConfigSave]: { req: SaveModelConfigInput; res: ModelConfigView }
  [IpcChannels.modelConfigRemove]: { req: IdInput; res: void }
  [IpcChannels.modelConfigTest]: { req: TestModelConfigInput; res: TestResult }
  [IpcChannels.modelConfigListModels]: { req: ListModelConfigInput; res: ModelListResult }
  [IpcChannels.modelProviderList]: { req: undefined; res: ProviderPreset[] }

  [IpcChannels.themeList]: { req: undefined; res: ThemeView[] }
  // 返回 null 表示用户在文件选择框里取消了
  [IpcChannels.themeImport]: { req: undefined; res: ThemeImportResult | null }
  [IpcChannels.themeRemove]: { req: IdInput; res: void }

  [IpcChannels.appearanceGet]: { req: undefined; res: AppearanceView }
  [IpcChannels.appearanceSave]: { req: AppearanceSettings; res: AppearanceSettings }
  [IpcChannels.appearancePickBackground]: { req: undefined; res: BackgroundPickResult }
  [IpcChannels.appearanceClearBackground]: { req: undefined; res: AppearanceSettings }

  [IpcChannels.skillList]: { req: SkillListInput; res: SkillView[] }
  // 返回 null 表示用户在文件选择框里取消了
  [IpcChannels.skillImport]: { req: undefined; res: SkillImportResult | null }
  [IpcChannels.skillRemove]: { req: SkillIdInput; res: void }
  [IpcChannels.skillSetEnabled]: { req: SetSkillEnabledInput; res: void }
  [IpcChannels.skillReveal]: { req: SkillIdInput; res: void }
  // 返回 null 表示在文件选择框里取消了
  [IpcChannels.skillImportZip]: { req: undefined; res: SkillImportResult | null }
  // 补回被删掉的内置技能，返回补回的数量
  [IpcChannels.skillRestoreBuiltin]: { req: undefined; res: number }

  [IpcChannels.pluginList]: { req: undefined; res: PluginView[] }
  [IpcChannels.pluginImport]: { req: undefined; res: PluginImportResult | null }
  [IpcChannels.pluginRemove]: { req: PluginIdInput; res: void }
  [IpcChannels.pluginSetEnabled]: { req: SetPluginEnabledInput; res: void }
  [IpcChannels.pluginReveal]: { req: PluginIdInput; res: void }
  [IpcChannels.pluginRunCommand]: { req: RunPluginCommandInput; res: PluginCommandResult }
  // 补回被删掉的内置插件，返回补回的数量
  [IpcChannels.pluginRestoreBuiltin]: { req: undefined; res: number }

  [IpcChannels.gitStatus]: { req: GitStatusInput; res: GitRepositoryState }
  [IpcChannels.gitStage]: { req: GitPathListInput; res: GitRepositoryState }
  [IpcChannels.gitUnstage]: { req: GitPathListInput; res: GitRepositoryState }
  [IpcChannels.gitDiff]: { req: GitDiffInput; res: GitDiff }
  [IpcChannels.gitCommit]: { req: GitCommitInput; res: GitCommitResult }
  // 丢弃改动是破坏性操作，落库前由界面确认
  [IpcChannels.gitDiscard]: { req: GitPathListInput; res: GitRepositoryState }
  [IpcChannels.gitSync]: { req: GitSyncInput; res: GitSyncResult }
}

export type IpcInvokeChannel = keyof IpcInvokeContract
export type IpcRequest<C extends IpcInvokeChannel> = IpcInvokeContract[C]['req']
export type IpcResponse<C extends IpcInvokeChannel> = IpcInvokeContract[C]['res']

/** 单向推送通道（webContents.send），用于流式回推与状态同步 */
export interface IpcEventContract {
  [IpcChannels.windowMaximizedChanged]: boolean
  [IpcChannels.agentEvent]: AgentStreamEvent
  [IpcChannels.permissionRequest]: PermissionRequest
  [IpcChannels.permissionCancelled]: { requestId: string }
  [IpcChannels.choiceRequest]: ChoiceRequest
  [IpcChannels.choiceCancelled]: { requestId: string }
  [IpcChannels.updateState]: UpdateState
  // 迷你输入框提交的内容转发给主窗口，由它按当前会话发起生成
  [IpcChannels.quickSubmit]: { prompt: string }
}

export type IpcEventChannel = keyof IpcEventContract
export type IpcEventPayload<C extends IpcEventChannel> = IpcEventContract[C]

import { useEffect, useState, type KeyboardEvent } from 'react'
import { Check, Loader2, Minimize2, Zap } from 'lucide-react'
import { PERMISSION_MODES, FONT_SIZES, type FontSize, type PermissionMode } from '@mini-coding/shared'
import type {
  CompactionSettings,
  DataDirState,
  McpServerConfig,
  McpServerStatus,
  QuickSettings,
  QuickState,
  WebToolsSetting
} from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { exactTokens, formatTokens } from '@renderer/lib/format'
import { useAppearanceStore } from '@renderer/stores/appearance'
import { useChatStore } from '@renderer/stores/chat'
import { useCompactionStore } from '@renderer/stores/compaction'
import { useModelConfigStore } from '@renderer/stores/modelConfig'
import { useSkillStore } from '@renderer/stores/skill'

/** 录制时按键名到 Electron accelerator 名称的映射 */
const KEY_NAMES: Record<string, string> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ' ': 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown'
}

/**
 * 把一次按键翻译成 Electron 的 accelerator 写法。
 * 只认 Ctrl / Alt / Shift 加一个主键；没有修饰键的单字符会被拒绝——
 * 那种组合注册成全局快捷键会把正常打字也抢走。
 */
function acceleratorFromEvent(event: KeyboardEvent<HTMLButtonElement>): string | null {
  const { key } = event
  if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return null

  const parts: string[] = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')

  let main = KEY_NAMES[key] ?? null
  if (!main && key.length === 1) main = key.toUpperCase()
  if (!main && /^F\d{1,2}$/.test(key)) main = key
  if (!main) return null

  if (parts.length === 0 && main.length === 1) return null

  return [...parts, main].join('+')
}

/** 通用设置：上下文压缩的参数，以及快捷弹窗的开关 */
export function GeneralSettings() {
  const sessionId = useChatStore((state) => state.sessionId)

  const state = useCompactionStore((store) => store.state)
  const busy = useCompactionStore((store) => store.busy)
  const notice = useCompactionStore((store) => store.notice)
  const load = useCompactionStore((store) => store.load)
  const save = useCompactionStore((store) => store.save)
  const run = useCompactionStore((store) => store.run)

  const configs = useModelConfigStore((store) => store.configs)
  const loadConfigs = useModelConfigStore((store) => store.load)

  // 数值输入先在本地编辑，失焦时才保存，避免每敲一个字就发一次请求
  const [threshold, setThreshold] = useState('')
  const [ratio, setRatio] = useState('')
  const [turns, setTurns] = useState('')

  // 快捷弹窗：状态来自主进程，registered 反映按键是否真的占用成功
  const [quick, setQuick] = useState<QuickState | null>(null)
  const [accelerator, setAccelerator] = useState('')
  /** 正在等待用户按键 */
  const [recording, setRecording] = useState(false)
  const [acceleratorError, setAcceleratorError] = useState<string | null>(null)

  /** 编辑前预览：打开后写文件会先给 diff，由用户逐块决定 */
  const [editPreview, setEditPreview] = useState(false)

  /** 新会话默认的权限模式；已经存在的会话各记各的 */
  const [defaultPermissionMode, setDefaultPermissionMode] = useState<PermissionMode>('ask')

  /** 联网工具：默认关闭，检索后端由用户自己填 */
  const [webSetting, setWebSetting] = useState<WebToolsSetting>({ enabled: false, searchUrl: '' })
  const [webUrlDraft, setWebUrlDraft] = useState('')

  /** MCP 服务器：命令与参数都由用户自己填，状态以主进程实际连接结果为准 */
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([])
  const [mcpStatuses, setMcpStatuses] = useState<McpServerStatus[]>([])
  const [mcpDraft, setMcpDraft] = useState({ name: '', command: '', args: '' })

  /** 数据保存位置：改完要重启才生效，所以状态里同时有「当前」与「待切换」 */
  const [dataDir, setDataDir] = useState<DataDirState | null>(null)
  const [copyExisting, setCopyExisting] = useState(true)

  useEffect(() => {
    void window.api.editPreview.get().then((setting) => setEditPreview(setting.enabled))
    void window.api.web.get().then((setting) => {
      setWebSetting(setting)
      setWebUrlDraft(setting.searchUrl)
    })
    void window.api.mcp.get().then((settings) => setMcpServers(settings.servers))
    void window.api.mcp.reload().then(setMcpStatuses)
    void window.api.dataDir.get().then(setDataDir)
    void window.api.permission.get().then((setting) => setDefaultPermissionMode(setting.defaultMode))
  }, [])

  async function updatePermissionMode(mode: PermissionMode): Promise<void> {
    const setting = await window.api.permission.save({ defaultMode: mode })
    setDefaultPermissionMode(setting.defaultMode)
  }

  async function updateEditPreview(enabled: boolean): Promise<void> {
    const setting = await window.api.editPreview.save({ enabled })
    setEditPreview(setting.enabled)
  }

  async function updateWeb(next: Partial<WebToolsSetting>): Promise<void> {
    const setting = await window.api.web.save({ ...webSetting, ...next })
    setWebSetting(setting)
    setWebUrlDraft(setting.searchUrl)
  }

  async function saveMcpServers(next: McpServerConfig[]): Promise<void> {
    setMcpServers(next)
    setMcpStatuses(await window.api.mcp.save({ servers: next }))
  }

  function updateMcpServer(id: string, patch: Partial<McpServerConfig>): void {
    void saveMcpServers(mcpServers.map((server) => (server.id === id ? { ...server, ...patch } : server)))
  }

  function addMcpServer(): void {
    const name = mcpDraft.name.trim()
    const command = mcpDraft.command.trim()
    if (!name || !command) return

    void saveMcpServers([
      ...mcpServers,
      {
        id: `mcp-${Date.now().toString(36)}`,
        name,
        command,
        args: mcpDraft.args.trim() ? mcpDraft.args.trim().split(/\s+/) : [],
        env: '',
        readOnly: false,
        enabled: true
      }
    ])

    setMcpDraft({ name: '', command: '', args: '' })
  }

  async function pickDataDir(): Promise<void> {
    setDataDir(await window.api.dataDir.choose({ copyExisting }))
  }

  async function resetDataDir(): Promise<void> {
    setDataDir(await window.api.dataDir.reset())
  }

  useEffect(() => {
    // 带上当前选中的技能：技能正文会进系统提示，估算要算进去
    void load(sessionId, useSkillStore.getState().selected)
  }, [load, sessionId])

  useEffect(() => {
    void loadConfigs()
  }, [loadConfigs])

  useEffect(() => {
    void window.api.quick.get().then((next) => {
      setQuick(next)
      setAccelerator(next.accelerator)
    })
  }, [])

  const settings = state?.settings ?? null

  useEffect(() => {
    if (!settings) return
    setThreshold(String(settings.threshold))
    setRatio(String(Math.round(settings.thresholdRatio * 100)))
    setTurns(String(settings.keepRecentTurns))
  }, [settings])

  function update(patch: Partial<CompactionSettings>): void {
    if (!settings) return
    void save({ ...settings, ...patch })
  }

  async function updateQuick(patch: Partial<QuickSettings>): Promise<void> {
    if (!quick) return
    setQuick(await window.api.quick.save({ ...quick, ...patch }))
  }

  const summaryConfig = configs.find((item) => item.id === settings?.summaryModelConfigId) ?? null

  return (
    <div className="space-y-4">
      <FontSizeSection />

      <ReasoningSection />

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body">历史上下文压缩</p>
            <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
              超过阈值时压缩较早对话，只影响发给模型的内容。
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings?.enabled ?? false}
            aria-label="自动压缩"
            disabled={!settings || busy}
            onClick={() => update({ enabled: !settings?.enabled })}
            className={cn(
              'relative h-4 w-8 shrink-0 rounded-full transition-colors disabled:opacity-40',
              settings?.enabled ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                settings?.enabled ? 'left-4' : 'left-0.5'
              )}
            />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-body-sm text-fg-muted">触发比例（窗口的 %）</span>
            <input
              type="number"
              aria-label="触发比例"
              min={10}
              max={95}
              step={5}
              value={ratio}
              disabled={!settings || busy}
              onChange={(event) => setRatio(event.target.value)}
              onBlur={() => {
                const value = Number(ratio)
                const next = Math.round(value) / 100
                if (Number.isFinite(value) && value >= 10 && value <= 95 && next !== settings?.thresholdRatio) {
                  update({ thresholdRatio: next })
                } else if (settings) {
                  setRatio(String(Math.round(settings.thresholdRatio * 100)))
                }
              }}
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-body-sm text-fg-muted">兜底触发阈值（无会话时）</span>
            <input
              type="number"
              aria-label="触发阈值"
              min={1000}
              step={1000}
              value={threshold}
              disabled={!settings || busy}
              onChange={(event) => setThreshold(event.target.value)}
              onBlur={() => {
                const value = Number(threshold)
                if (Number.isFinite(value) && value >= 1000 && value !== settings?.threshold) {
                  update({ threshold: Math.round(value) })
                } else if (settings) {
                  setThreshold(String(settings.threshold))
                }
              }}
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-body-sm text-fg-muted">保留最近轮数</span>
            <input
              type="number"
              aria-label="保留最近轮数"
              min={1}
              max={50}
              value={turns}
              disabled={!settings || busy}
              onChange={(event) => setTurns(event.target.value)}
              onBlur={() => {
                const value = Number(turns)
                if (Number.isFinite(value) && value >= 1 && value <= 50 && value !== settings?.keepRecentTurns) {
                  update({ keepRecentTurns: Math.round(value) })
                } else if (settings) {
                  setTurns(String(settings.keepRecentTurns))
                }
              }}
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-body-sm text-fg-muted">总结用的连接</span>
            <select
              aria-label="总结用的连接"
              value={settings?.summaryModelConfigId ?? ''}
              disabled={!settings || busy}
              onChange={(event) =>
                update({ summaryModelConfigId: event.target.value || null, summaryModel: null })
              }
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary"
            >
              <option value="">跟随当前会话</option>
              {configs.map((config) => (
                <option key={config.id} value={config.id}>
                  {config.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-body-sm text-fg-muted">总结用的模型</span>
            <select
              aria-label="总结用的模型"
              value={settings?.summaryModel ?? ''}
              disabled={!settings || busy || !summaryConfig}
              onChange={(event) => update({ summaryModel: event.target.value || null })}
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary disabled:opacity-50"
            >
              <option value="">连接的默认模型</option>
              {(summaryConfig?.models ?? []).map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <div className="min-w-0">
            <p className="text-body-sm">总结后自我校验</p>
            <p className="mt-0.5 text-meta leading-relaxed text-fg-muted">
              生成摘要后再让模型复查一遍，补上遗漏的路径、命令或约束。更准，但会多一次模型调用。
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings?.verifySummary ?? false}
            aria-label="总结后自我校验"
            disabled={!settings || busy}
            onClick={() => update({ verifySummary: !settings?.verifySummary })}
            className={cn(
              'relative h-4 w-8 shrink-0 rounded-full transition-colors disabled:opacity-40',
              settings?.verifySummary ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                settings?.verifySummary ? 'left-4' : 'left-0.5'
              )}
            />
          </button>
        </div>
      </section>

      <section className="space-y-2 rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body">当前会话</p>
            <p
              className="mt-0.5 text-body-sm text-fg-muted"
              title={
                state
                  ? `精确值：上下文 ${exactTokens(state.estimatedTokens)} / 触发线 ${exactTokens(
                      state.limitTokens
                    )} tokens`
                  : undefined
              }
            >
              {!sessionId
                ? '还没有会话，先开始一轮对话再压缩'
                : state
                  ? `上下文约 ${formatTokens(state.estimatedTokens)} tokens · 触发线 ${formatTokens(
                      state.limitTokens
                    )}`
                  : '正在读取…'}
            </p>
          </div>

          <button
            type="button"
            disabled={!sessionId || busy}
            onClick={() => void run()}
            className={cn(
              'flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-body-sm transition-opacity',
              sessionId && !busy
                ? 'bg-primary text-primary-fg hover:opacity-90'
                : 'cursor-not-allowed bg-surface-hover text-fg-muted'
            )}
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Minimize2 size={12} />}
            立即压缩
          </button>
        </div>

        {state?.summary && (
          <div className="space-y-1">
            <p className="text-meta text-fg-muted">
              摘要覆盖了 {state.compressedCount} 条消息
              {state.updatedAt ? ` · 更新于 ${new Date(state.updatedAt).toLocaleString()}` : ''}
            </p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-overlay p-2 text-meta leading-relaxed text-fg-muted">
              {state.summary}
            </pre>
          </div>
        )}

        {notice && (
          <p className={cn('text-meta', notice.kind === 'error' ? 'text-red-400' : 'text-fg-muted')}>
            {notice.text}
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body">快捷弹窗</p>
            <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
              快捷键唤出迷你输入框，内容发给当前会话。
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={quick?.enabled ?? false}
            aria-label="快捷弹窗"
            disabled={!quick}
            onClick={() => void updateQuick({ enabled: !quick?.enabled })}
            className={cn(
              'relative mt-0.5 h-4 w-8 shrink-0 rounded-full transition-colors disabled:opacity-40',
              quick?.enabled ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                quick?.enabled ? 'left-4' : 'left-0.5'
              )}
            />
          </button>
        </div>

        <div className="flex items-end gap-2">
          <label className="flex-1 space-y-1">
            <span className="text-body-sm text-fg-muted">快捷键</span>
            <button
              type="button"
              aria-label="快捷键"
              disabled={!quick}
              onClick={() => {
                setAcceleratorError(null)
                setRecording(true)
              }}
              onBlur={() => setRecording(false)}
              onKeyDown={(event) => {
                if (!recording) return

                // 录制期间按键不应该触发别的行为
                event.preventDefault()

                if (event.key === 'Escape') {
                  setRecording(false)
                  return
                }

                const next = acceleratorFromEvent(event)
                if (!next) {
                  setAcceleratorError('需要带 Ctrl / Alt / Shift，或换一个按键')
                  return
                }

                setRecording(false)
                setAcceleratorError(null)
                setAccelerator(next)
                void updateQuick({ accelerator: next })
              }}
              className={cn(
                'w-full rounded-md border px-2 py-1.5 text-left font-mono text-body-sm outline-none transition-colors disabled:opacity-40',
                recording
                  ? 'border-primary bg-overlay text-fg'
                  : 'border-border bg-overlay text-fg hover:border-primary/60'
              )}
            >
              {recording ? '按下组合键…' : accelerator || '点击后按下组合键'}
            </button>
          </label>

          <button
            type="button"
            aria-label="试一下快捷弹窗"
            disabled={!quick}
            onClick={() => void window.api.quick.show()}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
          >
            <Zap size={12} />
            试一下
          </button>
        </div>

        {acceleratorError && <p className="text-meta text-amber-400">{acceleratorError}</p>}

        {quick && (
          <p className={cn('text-meta', quick.error ? 'text-amber-400' : 'text-fg-muted')}>
            {!quick.enabled
              ? '已关闭，不会占用任何按键'
              : quick.registered
                ? '已生效，可以随时唤起'
                : (quick.error ?? '等待主进程注册')}
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <p className="text-body">新会话默认权限模式</p>

        <div className="space-y-1">
          {PERMISSION_MODES.map((item) => {
            const active = item.id === defaultPermissionMode
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => void updatePermissionMode(item.id)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                  active
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-transparent hover:bg-surface-hover'
                )}
              >
                <Check
                  size={11}
                  className={cn('mt-1 shrink-0', active ? 'opacity-100 text-primary' : 'opacity-0')}
                />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-body-sm', active ? 'text-fg' : 'text-fg-muted')}>
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-meta leading-snug text-fg-muted/80">
                    {item.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body">编辑前预览</p>
            <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
              写文件前先看 diff，可以只接受其中几处。
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={editPreview}
            aria-label="编辑前预览"
            onClick={() => void updateEditPreview(!editPreview)}
            className={cn(
              'relative mt-0.5 h-4 w-8 shrink-0 rounded-full transition-colors',
              editPreview ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                editPreview ? 'left-4' : 'left-0.5'
              )}
            />
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body">联网工具</p>
            <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
              打开后模型可以检索网页与打开链接。检索走你自己配置的服务，抓到的正文会算进上下文。
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={webSetting.enabled}
            aria-label="联网工具"
            onClick={() => void updateWeb({ enabled: !webSetting.enabled })}
            className={cn(
              'relative mt-0.5 h-4 w-8 shrink-0 rounded-full transition-colors',
              webSetting.enabled ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                webSetting.enabled ? 'left-4' : 'left-0.5'
              )}
            />
          </button>
        </div>

        <div className="space-y-1">
          <label className="text-body-sm text-fg-muted" htmlFor="web-search-url">
            检索服务地址（用 {'{query}'} 占位查询词；留空则只保留打开链接）
          </label>
          <input
            id="web-search-url"
            aria-label="检索服务地址"
            value={webUrlDraft}
            onChange={(event) => setWebUrlDraft(event.target.value)}
            onBlur={() => void updateWeb({ searchUrl: webUrlDraft.trim() })}
            placeholder="https://searx.example.com/search?format=json&q={query}"
            className="w-full rounded-md border border-border bg-overlay px-2 py-1 text-body-sm text-fg outline-none focus:border-primary"
          />
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="min-w-0">
          <p className="text-body">MCP 服务器</p>
          <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
            接进来的工具和内置工具走同一套权限确认。注意：MCP server 是本机代码，以应用自身的权限运行，这里不做沙箱。
          </p>
        </div>

        {mcpServers.length === 0 && <p className="text-body-sm text-fg-muted">还没有配置服务器。</p>}

        <div className="space-y-2">
          {mcpServers.map((server) => {
            const status = mcpStatuses.find((item) => item.id === server.id)

            return (
              <div key={server.id} className="space-y-1 rounded-md border border-border bg-overlay p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-body-sm text-fg">{server.name}</span>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      aria-label={`${server.readOnly ? '取消只读' : '设为只读'} ${server.name}`}
                      onClick={() => updateMcpServer(server.id, { readOnly: !server.readOnly })}
                      className={cn(
                        'rounded-md border border-border px-2 py-0.5 text-meta',
                        server.readOnly ? 'text-emerald-400' : 'text-fg-muted'
                      )}
                    >
                      {server.readOnly ? '只读' : '需确认'}
                    </button>

                    <button
                      type="button"
                      aria-label={`${server.enabled ? '停用' : '启用'} ${server.name}`}
                      onClick={() => updateMcpServer(server.id, { enabled: !server.enabled })}
                      className={cn(
                        'rounded-md border border-border px-2 py-0.5 text-meta',
                        server.enabled ? 'text-fg' : 'text-fg-muted'
                      )}
                    >
                      {server.enabled ? '已启用' : '已停用'}
                    </button>

                    <button
                      type="button"
                      aria-label={`删除 ${server.name}`}
                      onClick={() => void saveMcpServers(mcpServers.filter((item) => item.id !== server.id))}
                      className="rounded-md border border-border px-2 py-0.5 text-meta text-fg-muted hover:text-fg"
                    >
                      删除
                    </button>
                  </div>
                </div>

                <p className="truncate text-meta text-fg-muted">
                  {server.command} {server.args.join(' ')}
                </p>
                <p className={cn('text-meta', status?.error ? 'text-amber-400' : 'text-fg-muted')}>
                  {!server.enabled
                    ? '未启用'
                    : status?.error
                      ? status.error
                      : status?.connected
                        ? `已连接，${status.toolNames.length} 个工具`
                        : '尚未连接'}
                </p>
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="MCP 名称"
            value={mcpDraft.name}
            onChange={(event) => setMcpDraft({ ...mcpDraft, name: event.target.value })}
            placeholder="名称"
            className="w-24 rounded-md border border-border bg-overlay px-2 py-1 text-body-sm text-fg outline-none focus:border-primary"
          />
          <input
            aria-label="MCP 命令"
            value={mcpDraft.command}
            onChange={(event) => setMcpDraft({ ...mcpDraft, command: event.target.value })}
            placeholder="命令，例如 npx"
            className="w-28 rounded-md border border-border bg-overlay px-2 py-1 text-body-sm text-fg outline-none focus:border-primary"
          />
          <input
            aria-label="MCP 参数"
            value={mcpDraft.args}
            onChange={(event) => setMcpDraft({ ...mcpDraft, args: event.target.value })}
            placeholder="参数，空格分隔"
            className="min-w-32 flex-1 rounded-md border border-border bg-overlay px-2 py-1 text-body-sm text-fg outline-none focus:border-primary"
          />
          <button
            type="button"
            aria-label="添加 MCP 服务器"
            onClick={addMcpServer}
            className="rounded-md border border-border px-2 py-1 text-body-sm text-fg-muted hover:bg-surface-hover hover:text-fg"
          >
            添加
          </button>
        </div>
      </section>

      <section className="space-y-2 rounded-card border border-border bg-surface p-3">
        <div className="min-w-0">
          <p className="text-body">数据保存位置</p>
          <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
            会话、技能、插件、检查点与附件都放这里。<span className="text-amber-400">改完要重启才生效。</span>
          </p>
        </div>

        <p className="truncate font-mono text-meta text-fg-muted" title={dataDir?.current}>
          {dataDir?.current ?? '正在读取…'}
        </p>

        <label className="flex items-center gap-2 text-meta text-fg-muted">
          <input
            type="checkbox"
            aria-label="换目录时复制现有数据"
            checked={copyExisting}
            onChange={(event) => setCopyExisting(event.target.checked)}
          />
          换目录时复制现有数据
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="更改数据目录"
            onClick={() => void pickDataDir()}
            className="rounded-md border border-border px-2 py-1 text-meta text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            更改目录…
          </button>

          {(dataDir?.custom || dataDir?.pending) && (
            <button
              type="button"
              aria-label="恢复默认数据目录"
              onClick={() => void resetDataDir()}
              className="rounded-md border border-border px-2 py-1 text-meta text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              恢复默认
            </button>
          )}
        </div>

        {dataDir?.pending && (
          <p className="text-meta text-amber-400">重启后改用 {dataDir.pending}</p>
        )}

        {dataDir?.lastError && <p className="text-meta text-amber-400">{dataDir.lastError}</p>}
      </section>
    </div>
  )
}

/** 字号档位的中文名；顺序即展示顺序 */
const FONT_SIZE_LABELS: Record<FontSize, string> = {
  default: '默认',
  medium: '中',
  large: '大'
}

/** 界面字号：只放大文字，间距与控件尺寸保持不变 */
function FontSizeSection() {
  const fontSize = useAppearanceStore((state) => state.fontSize)
  const setFontSize = useAppearanceStore((state) => state.setFontSize)

  return (
    <section className="space-y-3 rounded-card border border-border bg-surface p-3">
      <div className="min-w-0">
        <p className="text-body">字体大小</p>
        <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
          只放大文字，间距与布局保持不变。
        </p>
      </div>

      <div className="flex items-center gap-2">
        {FONT_SIZES.map((size) => {
          const active = size === fontSize
          return (
            <button
              key={size}
              type="button"
              aria-pressed={active}
              onClick={() => void setFontSize(size)}
              className={cn(
                'rounded-md border px-3 py-1 text-body-sm transition-colors',
                active
                  ? 'border-primary/40 bg-primary/10 text-fg'
                  : 'border-border text-fg-muted hover:bg-surface-hover hover:text-fg'
              )}
            >
              {FONT_SIZE_LABELS[size]}
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** 对话里是否显示模型的思考过程 */
function ReasoningSection() {
  const showReasoning = useAppearanceStore((state) => state.showReasoning)
  const setShowReasoning = useAppearanceStore((state) => state.setShowReasoning)

  return (
    <section className="space-y-3 rounded-card border border-border bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body">显示思考过程</p>
          <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
            展开对话里的模型推理。默认收起。
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={showReasoning}
          aria-label="显示思考过程"
          onClick={() => void setShowReasoning(!showReasoning)}
          className={cn(
            'relative h-4 w-8 shrink-0 rounded-full transition-colors',
            showReasoning ? 'bg-primary' : 'bg-surface-hover'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
              showReasoning ? 'left-4' : 'left-0.5'
            )}
          />
        </button>
      </div>
    </section>
  )
}

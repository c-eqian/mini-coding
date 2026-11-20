import { useEffect, useState, type KeyboardEvent } from 'react'
import { Loader2, Minimize2, Zap } from 'lucide-react'
import type { CompactionSettings, QuickSettings, QuickState } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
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

  useEffect(() => {
    void window.api.editPreview.get().then((setting) => setEditPreview(setting.enabled))
  }, [])

  async function updateEditPreview(enabled: boolean): Promise<void> {
    const setting = await window.api.editPreview.save({ enabled })
    setEditPreview(setting.enabled)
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
      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">历史上下文压缩</p>
            <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">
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
            <span className="text-xs text-fg-muted">触发比例（窗口的 %）</span>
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
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-xs outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs text-fg-muted">触发阈值（窗口未知时）</span>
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
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-xs outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs text-fg-muted">保留最近轮数</span>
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
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-xs outline-none transition-colors focus:border-primary"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs text-fg-muted">总结用的连接</span>
            <select
              aria-label="总结用的连接"
              value={settings?.summaryModelConfigId ?? ''}
              disabled={!settings || busy}
              onChange={(event) =>
                update({ summaryModelConfigId: event.target.value || null, summaryModel: null })
              }
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-xs outline-none transition-colors focus:border-primary"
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
            <span className="text-xs text-fg-muted">总结用的模型</span>
            <select
              aria-label="总结用的模型"
              value={settings?.summaryModel ?? ''}
              disabled={!settings || busy || !summaryConfig}
              onChange={(event) => update({ summaryModel: event.target.value || null })}
              className="w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-xs outline-none transition-colors focus:border-primary disabled:opacity-50"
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
      </section>

      <section className="space-y-2 rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">当前会话</p>
            <p className="mt-0.5 text-xs text-fg-muted">
              {!sessionId
                ? '还没有会话，先开始一轮对话再压缩'
                : state
                  ? `上下文约 ${state.estimatedTokens} tokens · 触发线 ${state.limitTokens}`
                  : '正在读取…'}
            </p>
          </div>

          <button
            type="button"
            disabled={!sessionId || busy}
            onClick={() => void run()}
            className={cn(
              'flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-opacity',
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
            <p className="text-[11px] text-fg-muted">
              摘要覆盖了 {state.compressedCount} 条消息
              {state.updatedAt ? ` · 更新于 ${new Date(state.updatedAt).toLocaleString()}` : ''}
            </p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-overlay p-2 text-[11px] leading-relaxed text-fg-muted">
              {state.summary}
            </pre>
          </div>
        )}

        {notice && (
          <p className={cn('text-[11px]', notice.kind === 'error' ? 'text-red-400' : 'text-fg-muted')}>
            {notice.text}
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">快捷弹窗</p>
            <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">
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
            <span className="text-xs text-fg-muted">快捷键</span>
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
                'w-full rounded-md border px-2 py-1.5 text-left font-mono text-xs outline-none transition-colors disabled:opacity-40',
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
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
          >
            <Zap size={12} />
            试一下
          </button>
        </div>

        {acceleratorError && <p className="text-[11px] text-amber-400">{acceleratorError}</p>}

        {quick && (
          <p className={cn('text-[11px]', quick.error ? 'text-amber-400' : 'text-fg-muted')}>
            {!quick.enabled
              ? '已关闭，不会占用任何按键'
              : quick.registered
                ? '已生效，可以随时唤起'
                : (quick.error ?? '等待主进程注册')}
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-card border border-border bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">编辑前预览</p>
            <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">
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
    </div>
  )
}

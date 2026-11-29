import { useEffect, useState } from 'react'
import { FolderOpen, Puzzle, RotateCcw, Trash2, Upload } from 'lucide-react'
import type { PluginView } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { usePluginStore } from '@renderer/stores/plugin'

/** 设置页「插件」tab：管理单文件插件，查看它们注册的工具与日志 */
export function PluginSettings() {
  const plugins = usePluginStore((state) => state.plugins)
  const loading = usePluginStore((state) => state.loading)
  const load = usePluginStore((state) => state.load)
  const importPlugin = usePluginStore((state) => state.importPlugin)
  const removePlugin = usePluginStore((state) => state.removePlugin)
  const setEnabled = usePluginStore((state) => state.setEnabled)
  const reveal = usePluginStore((state) => state.reveal)
  const error = usePluginStore((state) => state.error)

  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    void load()
  }, [load])

  async function handleImport(): Promise<void> {
    const result = await importPlugin()
    if (!result) return
    setMessage(result.ok ? null : { kind: 'error', text: result.message ?? '导入失败' })
  }

  /** 补回被删掉的内置插件；用户改过的不会被覆盖 */
  async function handleRestoreBuiltin(): Promise<void> {
    const restored = await window.api.plugin.restoreBuiltin()
    setMessage({
      kind: 'ok',
      text: restored > 0 ? `已补回 ${restored} 个内置插件` : '内置插件都在，无需恢复'
    })
    await load()
  }

  async function handleRemove(plugin: PluginView): Promise<void> {
    if (!window.confirm(`确定删除插件「${plugin.name}」吗？文件会被一并删除。`)) return
    await removePlugin(plugin.id)
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="flex items-center gap-2 break-all text-meta text-amber-400">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 rounded-md border border-border px-2 py-0.5 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            重试
          </button>
        </p>
      )}

      <div className="flex items-center justify-between">
        <p className="text-body-sm text-fg-muted">已安装 {plugins.length} 个插件</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleImport()}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Upload size={12} />
            导入插件
          </button>
          <button
            type="button"
            aria-label="恢复内置插件"
            title="恢复被删掉的内置插件"
            onClick={() => void handleRestoreBuiltin()}
            className="grid h-[30px] w-[30px] place-items-center rounded-md border border-border text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      <p className="rounded-md border border-border bg-surface px-3 py-2 text-meta leading-relaxed text-fg-muted">
        插件以应用自身的权限运行，只导入确认过来源的文件。
      </p>

      {message && (
        <p
          className={cn(
            'rounded-md border px-3 py-2 text-body-sm leading-relaxed',
            message.kind === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-400'
              : 'border-border bg-surface text-fg-muted'
          )}
        >
          {message.text}
        </p>
      )}

      {plugins.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border py-10 text-center">
          <Puzzle size={18} className="text-fg-muted" />
          <p className="text-body">{loading ? '正在读取插件…' : '还没有插件'}</p>
          <p className="max-w-[320px] text-body-sm leading-relaxed text-fg-muted">
            单个 .js 文件，导出 activate(api)。
          </p>
        </div>
      ) : (
        plugins.map((plugin) => (
          <PluginCard
            key={plugin.id}
            plugin={plugin}
            onToggle={() => void setEnabled(plugin.id, !plugin.enabled)}
            onReveal={() => void reveal(plugin.id)}
            onRemove={() => void handleRemove(plugin)}
          />
        ))
      )}
    </div>
  )
}

interface PluginCardProps {
  plugin: PluginView
  onToggle: () => void
  onReveal: () => void
  onRemove: () => void
}

function PluginCard({ plugin, onToggle, onReveal, onRemove }: PluginCardProps) {
  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-body">{plugin.name}</span>
            {plugin.builtin && (
              <span className="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted">
                内置
              </span>
            )}
            {plugin.version && (
              <span className="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted">
                v{plugin.version}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-body-sm text-fg-muted" title={plugin.path}>
            {plugin.path}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            role="switch"
            aria-checked={plugin.enabled}
            aria-label={`${plugin.enabled ? '停用' : '启用'}插件 ${plugin.name}`}
            title={plugin.enabled ? '已启用' : '已停用'}
            onClick={onToggle}
            className={cn(
              'relative h-4 w-8 rounded-full transition-colors',
              plugin.enabled ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                plugin.enabled ? 'left-4' : 'left-0.5'
              )}
            />
          </button>

          <button
            type="button"
            aria-label={`打开插件文件 ${plugin.name}`}
            title="打开所在位置"
            onClick={onReveal}
            className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <FolderOpen size={13} />
          </button>
          <button
            type="button"
            aria-label={`删除插件 ${plugin.name}`}
            title="删除"
            onClick={onRemove}
            className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-red-600 hover:text-white"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {plugin.description && (
        <p className="mt-2 text-body-sm leading-relaxed text-fg-muted">{plugin.description}</p>
      )}

      {plugin.error && (
        <p className="mt-2 text-body-sm leading-relaxed text-red-400">加载失败：{plugin.error}</p>
      )}

      {plugin.enabled && (plugin.tools.length > 0 || plugin.commands.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {plugin.tools.map((tool) => (
            <span
              key={tool.name}
              title={`${tool.kind} · ${tool.description}`}
              className="rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted"
            >
              工具 {tool.name} · {tool.kind}
            </span>
          ))}
          {plugin.commands.map((command) => (
            <span
              key={command.name}
              title={command.description}
              className="rounded border border-border px-1.5 py-0.5 text-meta text-fg-muted"
            >
              /{command.name}
            </span>
          ))}
        </div>
      )}

      {plugin.logs.length > 0 && (
        <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded bg-overlay p-2 text-meta leading-relaxed text-fg-muted">
          {plugin.logs.join('\n')}
        </pre>
      )}
    </div>
  )
}

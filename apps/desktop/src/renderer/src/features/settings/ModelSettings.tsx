import { useEffect, useState } from 'react'
import { Cpu, Pencil, Plus, Trash2 } from 'lucide-react'
import type { ModelConfigView, ProviderPreset } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useModelConfigStore } from '@renderer/stores/modelConfig'
import { ModelForm } from './ModelForm'

/** 设置页「模型」tab：管理模型配置并测试连通性 */
export function ModelSettings() {
  const configs = useModelConfigStore((state) => state.configs)
  const presets = useModelConfigStore((state) => state.presets)
  const loading = useModelConfigStore((state) => state.loading)
  const load = useModelConfigStore((state) => state.load)
  const remove = useModelConfigStore((state) => state.remove)
  const error = useModelConfigStore((state) => state.error)

  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  useEffect(() => {
    void load()
  }, [load])

  const editing = configs.find((item) => item.id === editingId) ?? null
  const formVisible = creating || editing !== null

  function closeForm(): void {
    setCreating(false)
    setEditingId(null)
  }

  async function handleRemove(config: ModelConfigView): Promise<void> {
    if (!window.confirm(`确定删除「${config.label}」吗？`)) return
    await remove(config.id)
  }

  if (presets.length === 0) {
    return <p className="text-body-sm text-fg-muted">{loading ? '正在读取供应商信息…' : '未能加载供应商信息'}</p>
  }

  if (formVisible) {
    return <ModelForm presets={presets} initial={editing} onDone={closeForm} />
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
        <p className="text-body-sm text-fg-muted">已配置 {configs.length} 个模型</p>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          <Plus size={13} />
          新增模型
        </button>
      </div>

      {configs.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border py-10 text-center">
          <Cpu size={18} className="text-fg-muted" />
          <p className="text-body">还没有配置模型</p>
          <p className="max-w-[280px] text-body-sm leading-relaxed text-fg-muted">
            添加后可在对话里选择，并先测试连通性。
          </p>
        </div>
      ) : (
        configs.map((config) => (
          <ModelCard
            key={config.id}
            config={config}
            presets={presets}
            onEdit={() => setEditingId(config.id)}
            onRemove={() => void handleRemove(config)}
          />
        ))
      )}
    </div>
  )
}

interface ModelCardProps {
  config: ModelConfigView
  presets: ProviderPreset[]
  onEdit: () => void
  onRemove: () => void
}

function ModelCard({ config, presets, onEdit, onRemove }: ModelCardProps) {
  const providerLabel = presets.find((item) => item.id === config.providerId)?.label ?? config.providerId

  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-body font-medium">{config.label}</p>
          <p className="mt-0.5 truncate text-body-sm text-fg-muted">
            {providerLabel} · 默认 {config.model}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="编辑"
            title="编辑"
            onClick={onEdit}
            className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            aria-label="删除"
            title="删除"
            onClick={onRemove}
            className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-red-600 hover:text-white"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <p className="mt-2 truncate text-body-sm text-fg-muted">{config.baseUrl}</p>

      <div className="mt-2 flex items-center gap-1.5">
        <span
          className={cn(
            'inline-block rounded px-1.5 py-0.5 text-meta',
            config.hasApiKey
              ? 'bg-emerald-500/10 text-emerald-400'
              : config.apiKeyUnreadable
                ? 'bg-amber-500/10 text-amber-400'
                : 'bg-surface-hover text-fg-muted'
          )}
        >
          {config.hasApiKey
            ? '已配置密钥'
            : config.apiKeyUnreadable
              ? '密钥已失效'
              : '未配置密钥'}
        </span>
        <span className="inline-block rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted">
          {config.models.length} 个模型
        </span>
      </div>
    </div>
  )
}

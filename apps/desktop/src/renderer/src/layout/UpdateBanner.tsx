import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { UpdateState } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

/**
 * 更新提示条。
 * 只在真有事时出现（有新版本 / 正在下载 / 待安装 / 出错），其余状态一律不占位置。
 */
export function UpdateBanner() {
  const [state, setState] = useState<UpdateState>({ status: 'idle', reason: null })
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const off = window.api.update.onState(setState)
    void window.api.update.get().then(setState)

    return off
  }, [])

  const visible =
    state.status === 'available' ||
    state.status === 'downloading' ||
    state.status === 'ready' ||
    state.status === 'error'

  if (!visible || dismissed) return null

  const isError = state.status === 'error'

  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-2 border-b px-3 py-1.5 text-xs',
        isError
          ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          : 'border-border bg-overlay text-fg-muted'
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        {state.status === 'available' && `有新版本 ${state.version} 可以更新`}
        {state.status === 'downloading' && `正在下载新版本 ${state.percent}%`}
        {state.status === 'ready' && `${state.version} 已下载，重启后安装`}
        {state.status === 'error' && `更新出错：${state.message}`}
      </span>

      {state.status === 'available' && (
        <button
          type="button"
          onClick={() => void window.api.update.download()}
          className="rounded-md border border-border px-2 py-0.5 text-[11px] hover:bg-surface-hover hover:text-fg"
        >
          下载
        </button>
      )}

      {state.status === 'ready' && (
        <button
          type="button"
          onClick={() => void window.api.update.install()}
          className="rounded-md bg-primary px-2 py-0.5 text-[11px] text-primary-fg hover:opacity-90"
        >
          重启并安装
        </button>
      )}

      {isError && (
        <button
          type="button"
          onClick={() => void window.api.update.check()}
          className="rounded-md border border-border px-2 py-0.5 text-[11px] hover:bg-surface-hover hover:text-fg"
        >
          重试
        </button>
      )}

      <button
        type="button"
        aria-label="忽略更新提示"
        onClick={() => setDismissed(true)}
        className="rounded-md p-0.5 hover:bg-surface-hover hover:text-fg"
      >
        <X size={12} />
      </button>
    </div>
  )
}

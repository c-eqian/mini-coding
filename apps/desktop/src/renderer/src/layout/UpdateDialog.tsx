import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Download, X } from 'lucide-react'
import type { UpdateState } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

/**
 * 更新弹窗。
 * 只有「真的有事要用户决定」才出现：发现新版本、正在下载、待安装。
 * 后台自查失败、已是最新这类状态一律不弹——那是用户没问的事。
 */
export function UpdateDialog() {
  const [state, setState] = useState<UpdateState>({ status: 'idle', reason: null })
  /** 发现新版本时点了「暂不」；下载仍在后台进行，完成后还会再弹一次 */
  const [dismissedAvailable, setDismissedAvailable] = useState(false)
  /** 待安装时点了「稍后」；本次运行不再弹 */
  const [dismissedReady, setDismissedReady] = useState(false)
  /**
   * 下载中点了「后台下载」或关闭。
   * 下载状态自己会持续推百分比，不挡的话每推一次都把窗口顶回来，
   * 用户点了等于没点。
   */
  const [dismissedDownloading, setDismissedDownloading] = useState(false)

  useEffect(() => {
    const off = window.api.update.onState(setState)
    void window.api.update.get().then(setState)

    return off
  }, [])

  // 离开下载态就把「后台下载」的忽略标记清掉：
  // 否则下次真的下载时窗口又不弹了，用户会以为没在装
  useEffect(() => {
    if (state.status !== 'downloading') setDismissedDownloading(false)
    // 主动再查一次更新时（checking → available）应当重新询问，
    // 不能因为上次点过「暂不」就一直不弹
    if (state.status !== 'available') setDismissedAvailable(false)
  }, [state.status])

  const isNewVersion = state.status === 'available'
  const isDownloading = state.status === 'downloading'
  const isReady = state.status === 'ready'

  const visible =
    (isNewVersion && !dismissedAvailable) ||
    (isDownloading && !dismissedDownloading) ||
    (isReady && !dismissedReady)

  /** 「暂不」：只关窗，不下载。用户没说现在要，就不能背着拉几十兆 */
  function deferDownload(): void {
    setDismissedAvailable(true)
  }

  /** 后台下载：关窗，下载继续，完成后会再弹 */
  function hideWhileDownloading(): void {
    setDismissedDownloading(true)
  }

  /**
   * 真的开始下载。
   * 这里不设 dismissedAvailable：状态会自然切到 downloading，
   * 提前关窗会让弹窗闪一下再出现，看起来像点错了。
   */
  function startDownload(): void {
    void window.api.update.download()
  }

  function close(): void {
    if (isReady) {
      setDismissedReady(true)
      return
    }
    if (isDownloading) hideWhileDownloading()
    else setDismissedAvailable(true)
  }
  // Esc 与右上角关闭等价，处理方式随当前状态走（钩子必须在提前返回之前）
  useEffect(() => {
    if (!visible) return

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return
      event.preventDefault()

      // 这里按状态重新分派，而不是依赖上面的 close：
      // close 每次渲染都是新引用，放进依赖会让监听器反复卸载重装
      if (isReady) setDismissedReady(true)
      else if (isDownloading) setDismissedDownloading(true)
      else setDismissedAvailable(true)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [visible, isReady, isDownloading])

  if (!visible) return null

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-8">
      <div className="absolute inset-0 bg-black/50" onClick={close} aria-hidden="true" />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="软件更新"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
        className="relative z-10 w-[440px] max-w-full rounded-card border border-border bg-overlay p-4 shadow-2xl"
      >
        <div className="flex items-start gap-2">
          <Download size={15} className="mt-0.5 shrink-0 text-fg-muted" />
          <div className="min-w-0 flex-1">
            {state.status === 'available' && (
              <>
                <p className="text-body font-medium">发现新版本 {state.version}</p>
                {state.notes && (
                  <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-surface/60 px-2.5 py-2 text-meta leading-relaxed text-fg-muted">
                    {state.notes}
                  </p>
                )}
              </>
            )}

            {state.status === 'downloading' && (
              <>
                <p className="text-body font-medium">正在下载新版本</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-hover">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${state.percent}%` }}
                  />
                </div>
                <p className="mt-1.5 text-meta text-fg-muted">{state.percent}%</p>
              </>
            )}

            {state.status === 'ready' && (
              <p className="text-body font-medium">新版本 {state.version} 已准备好</p>
            )}
          </div>

          <button
            type="button"
            aria-label="关闭更新提示"
            onClick={close}
            className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <X size={13} />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          {state.status === 'available' && (
            <>
              <button
                type="button"
                onClick={deferDownload}
                className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
              >
                暂不
              </button>
              <button
                type="button"
                onClick={startDownload}
                className="rounded-md bg-primary px-2.5 py-1 text-body-sm text-primary-fg transition-opacity hover:opacity-90"
              >
                下载并安装
              </button>
            </>
          )}

          {state.status === 'downloading' && (
            <button
              type="button"
              onClick={hideWhileDownloading}
              className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              后台下载
            </button>
          )}

          {state.status === 'ready' && (
            <>
              <button
                type="button"
                onClick={() => setDismissedReady(true)}
                className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
              >
                稍后
              </button>
              <button
                type="button"
                onClick={() => void window.api.update.install()}
                className={cn(
                  'rounded-md bg-primary px-2.5 py-1 text-body-sm text-primary-fg transition-opacity hover:opacity-90'
                )}
              >
                立即重启并安装
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  )
}

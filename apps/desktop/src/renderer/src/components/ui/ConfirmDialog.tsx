import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle } from 'lucide-react'

interface ConfirmDialogProps {
  title: string
  description: string
  confirmLabel: string
  /** 破坏性操作把确认按钮标红 */
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** 通用确认弹层：用于丢弃改动这类不可撤销的操作 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  // Esc 取消，弹层打开期间吞掉这个按键
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onCancel()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-8">
      <div
        data-testid="confirm-overlay"
        className="absolute inset-0 bg-black/50"
        onClick={onCancel}
        aria-hidden="true"
      />

      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
        className="relative z-10 w-[360px] max-w-full rounded-card border border-border bg-overlay p-4 shadow-2xl"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle
            size={15}
            className={destructive ? 'mt-0.5 shrink-0 text-red-400' : 'mt-0.5 shrink-0 text-fg-muted'}
          />
          <div className="min-w-0">
            <p className="text-body font-medium">{title}</p>
            <p className="mt-1 break-words text-body-sm leading-relaxed text-fg-muted">{description}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              destructive
                ? 'rounded-md bg-red-600 px-2.5 py-1 text-body-sm text-white transition-opacity hover:opacity-90'
                : 'rounded-md bg-primary px-2.5 py-1 text-body-sm text-primary-fg transition-opacity hover:opacity-90'
            }
          >
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

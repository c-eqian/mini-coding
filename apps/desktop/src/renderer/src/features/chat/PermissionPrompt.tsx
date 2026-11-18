import { ShieldAlert } from 'lucide-react'
import type { PermissionDecision, PermissionRequest } from '@mini-coding/shared'
import { formatToolArgs } from './toolArgs'

interface PermissionPromptProps {
  request: PermissionRequest
  onRespond: (decision: PermissionDecision) => void
}

/** 写文件与执行命令前拦一道，由用户决定是否放行 */
export function PermissionPrompt({ request, onRespond }: PermissionPromptProps) {
  const isExecute = request.risk === 'execute'

  return (
    <div className="rounded-card border border-amber-500/40 bg-amber-500/10 p-3">
      <div className="flex items-start gap-2">
        <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-400" />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-amber-300">
            需要确认：{isExecute ? '执行命令' : '修改文件'}
          </p>
          <p className="mt-0.5 break-all text-xs text-fg-muted">{request.summary}</p>
          <pre className="mt-2 max-h-32 overflow-auto rounded bg-overlay p-2 text-[11px] leading-relaxed text-fg-muted">
            {formatToolArgs(request.call.arguments)}
          </pre>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onRespond('deny')}
          className="rounded-md border border-border px-2.5 py-1 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          拒绝
        </button>
        <button
          type="button"
          onClick={() => onRespond('allow-session')}
          className="rounded-md border border-border px-2.5 py-1 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          本次会话都允许
        </button>
        <button
          type="button"
          onClick={() => onRespond('allow')}
          className="rounded-md bg-primary px-2.5 py-1 text-xs text-primary-fg transition-opacity hover:opacity-90"
        >
          允许
        </button>
      </div>
    </div>
  )
}

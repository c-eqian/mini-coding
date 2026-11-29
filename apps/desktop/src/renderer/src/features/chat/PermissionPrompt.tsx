import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import type { PermissionDecision, PermissionRequest } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { formatToolArgs } from './toolArgs'

interface PermissionPromptProps {
  request: PermissionRequest
  onRespond: (
    decision: PermissionDecision,
    options?: { acceptedHunks?: number[]; scopeKey?: string }
  ) => void
}

/** 写文件与执行命令前拦一道，由用户决定是否放行；带 diff 预览时可以逐块选择 */
export function PermissionPrompt({ request, onRespond }: PermissionPromptProps) {
  const isExecute = request.risk === 'execute'
  const preview = request.preview ?? null

  // 默认全选：想全部接受时直接点确认，挑着来时才取消几块
  const [accepted, setAccepted] = useState<number[]>(
    () => preview?.hunks.map((hunk) => hunk.index) ?? []
  )

  return (
    <div className="rounded-card border border-amber-500/40 bg-amber-500/10 p-3">
      <div className="flex items-start gap-2">
        <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-400" />

        <div className="min-w-0 flex-1">
          <p className="text-body-sm font-medium text-amber-300">
            需要确认：{isExecute ? '执行命令' : '修改文件'}
          </p>
          <p className="mt-0.5 break-all text-body-sm text-fg-muted">{request.summary}</p>

          {!preview && (
            <pre className="mt-2 max-h-32 overflow-auto rounded bg-overlay p-2 text-meta leading-relaxed text-fg-muted">
              {formatToolArgs(request.call.arguments)}
            </pre>
          )}
        </div>
      </div>

      {preview && (
        <div className="mt-2 space-y-1.5">
          <p className="text-meta text-fg-muted">
            {preview.action === 'create' ? '新建' : '改动'} {preview.path} · 共 {preview.hunks.length}{' '}
            处 · {preview.beforeLines} → {preview.afterLines} 行
          </p>

          {preview.hunks.map((hunk) => (
            <label
              key={hunk.index}
              className="block cursor-pointer rounded border border-border bg-overlay p-1.5"
            >
              <span className="flex items-center gap-1.5 text-meta text-fg-muted">
                <input
                  type="checkbox"
                  aria-label={`接受第 ${hunk.index + 1} 处改动`}
                  checked={accepted.includes(hunk.index)}
                  onChange={() =>
                    setAccepted((current) =>
                      current.includes(hunk.index)
                        ? current.filter((index) => index !== hunk.index)
                        : [...current, hunk.index]
                    )
                  }
                />
                第 {hunk.index + 1} 处（原文件第 {hunk.start} 行起）
              </span>

              <span className="mt-1 block max-h-40 overflow-auto font-mono text-meta leading-relaxed">
                {hunk.lines.map((line, index) => (
                  <span
                    key={index}
                    className={cn(
                      'block whitespace-pre-wrap break-all',
                      line.kind === 'add'
                        ? 'text-emerald-400'
                        : line.kind === 'remove'
                          ? 'text-red-400/80'
                          : 'text-fg-muted'
                    )}
                  >
                    {line.kind === 'add' ? '+ ' : line.kind === 'remove' ? '- ' : '  '}
                    {line.text || ' '}
                  </span>
                ))}
              </span>
            </label>
          ))}
        </div>
      )}

      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onRespond('deny')}
          className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          拒绝
        </button>

        {preview ? (
          <>
            <button
              type="button"
              aria-label="应用所选改动"
              disabled={accepted.length === 0}
              onClick={() => onRespond('allow-hunks', { acceptedHunks: accepted })}
              className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
            >
              应用所选（{accepted.length}/{preview.hunks.length}）
            </button>
            <button
              type="button"
              onClick={() => onRespond('allow')}
              className="rounded-md bg-primary px-2.5 py-1 text-body-sm text-primary-fg transition-opacity hover:opacity-90"
            >
              全部允许
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onRespond('allow-session', { scopeKey: request.grant?.key })}
              className="rounded-md border border-border px-2.5 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              {request.grant ? `本会话允许${request.grant.label}` : '本次会话都允许'}
            </button>
            <button
              type="button"
              onClick={() => onRespond('allow')}
              className="rounded-md bg-primary px-2.5 py-1 text-body-sm text-primary-fg transition-opacity hover:opacity-90"
            >
              允许
            </button>
          </>
        )}
      </div>
    </div>
  )
}

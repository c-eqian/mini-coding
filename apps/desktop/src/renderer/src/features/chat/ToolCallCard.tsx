import { useEffect, useRef, useState } from 'react'
import { Ban, Check, ChevronRight, Loader2, ShieldAlert, X, type LucideIcon } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import type { ToolCallStatus } from '@renderer/stores/chat'
import { ToolCallDetail } from './ToolCallDetail'
import { describeToolCall, describeToolStats } from './toolArgs'

interface StatusMeta {
  icon: LucideIcon
  label: string
  className: string
  spin?: boolean
}

const STATUS_META: Record<ToolCallStatus, StatusMeta> = {
  running: { icon: Loader2, label: '执行中', className: 'text-fg-muted', spin: true },
  'awaiting-permission': { icon: ShieldAlert, label: '等待确认', className: 'text-amber-400' },
  success: { icon: Check, label: '完成', className: 'text-emerald-400' },
  error: { icon: X, label: '失败', className: 'text-red-400' },
  denied: { icon: Ban, label: '已拒绝', className: 'text-amber-400' }
}

interface ToolCallCardProps {
  name: string
  args: string
  status: ToolCallStatus
  output: string
  /** 生成中正在跑的那一步：默认展开，跑完自动收起 */
  active?: boolean
}

/**
 * 一次工具调用，分三档：
 * 折叠一行说清做了什么；展开看具体改动（增删、正文、命令）；原始参数再点一层。
 */
export function ToolCallCard({ name, args, status, output, active = false }: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(active)
  const previousActive = useRef(active)
  const meta = STATUS_META[status]
  const Icon = meta.icon
  const { action, target } = describeToolCall(name, args)
  const stats = describeToolStats(name, args, output)

  // 只在「轮到这个调用」与「这一步跑完」时翻转，其余时间尊重用户的手动开关
  useEffect(() => {
    if (previousActive.current === active) return
    previousActive.current = active
    setExpanded(active)
  }, [active])

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <button
        type="button"
        title={name}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-2 px-2.5 py-2 text-body-sm transition-colors hover:bg-surface-hover"
      >
        <ChevronRight
          size={12}
          className={cn('shrink-0 text-fg-muted transition-transform', expanded && 'rotate-90')}
        />
        <Icon size={12} className={cn('shrink-0', meta.className, meta.spin && 'animate-spin')} />
        <span className="shrink-0">{action}</span>
        {target && (
          <span
            className="min-w-0 flex-1 truncate text-left font-mono text-fg-muted"
            title={target}
          >
            {target}
          </span>
        )}
        {stats && (
          <span className="shrink-0 tabular-nums">
            {stats.lines !== undefined && <span className="text-fg-muted">· {stats.lines} 行</span>}
            {stats.added !== undefined && (
              <>
                <span className="text-emerald-400">+{stats.added}</span>{' '}
                <span className="text-red-400">-{stats.removed ?? 0}</span>
              </>
            )}
            {stats.exitCode !== undefined && (
              <span className="text-red-400" title="命令返回非 0 退出码">
                退出码 {stats.exitCode}
              </span>
            )}
          </span>
        )}
        <span className={cn('ml-auto shrink-0', meta.className)}>{meta.label}</span>
      </button>

      {expanded && (
        <div className="border-t border-border px-2.5 py-2">
          <ToolCallDetail name={name} args={args} output={output} />
        </div>
      )}
    </div>
  )
}

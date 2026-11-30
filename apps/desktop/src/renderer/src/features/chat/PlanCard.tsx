import { useState } from 'react'
import { ChevronRight, FileText } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { Markdown } from './Markdown'

interface PlanCardProps {
  content: string
  /** 点「开始实施」：切到请求审批并按这份方案开工 */
  onStart?: () => void
}

/**
 * 计划模式下产出的方案。
 * 比正文小一档、行距紧，默认展开但可折成一行，长方案不占满屏。
 */
export function PlanCard({ content, onStart }: PlanCardProps) {
  const [open, setOpen] = useState(true)
  const steps = content.split('\n').filter((line) => /^\s*(\d+[.、]|[-*]\s)/.test(line)).length

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface-raised">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? '收起方案' : '展开方案'}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
      >
        <ChevronRight size={12} className={cn('shrink-0 transition-transform', open && 'rotate-90')} />
        <FileText size={12} className="shrink-0" />
        <span className="shrink-0">方案</span>
        {steps > 0 && <span className="shrink-0 text-fg-muted/70">· {steps} 步</span>}
      </button>

      {open && (
        <div className="border-t border-border px-3 py-2 text-body-sm leading-relaxed">
          <Markdown content={content} compact />
        </div>
      )}

      {onStart && open && (
        <div className="flex justify-end border-t border-border px-3 py-1.5">
          <button
            type="button"
            onClick={onStart}
            className="rounded-md bg-primary px-2.5 py-1 text-meta text-primary-fg transition-opacity hover:opacity-90"
          >
            开始实施
          </button>
        </div>
      )}
    </div>
  )
}

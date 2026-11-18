import { useState } from 'react'
import { Brain, ChevronRight } from 'lucide-react'
import { cn } from '@renderer/lib/cn'

interface ThinkingBlockProps {
  text: string
  /** 生成中时给出进行中的提示 */
  streaming?: boolean
}

/** 思考过程折叠块：默认只占一行，点击展开查看全文 */
export function ThinkingBlock({ text, streaming = false }: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="mb-2 overflow-hidden rounded-lg border border-border bg-overlay">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-xs text-fg-muted transition-colors hover:text-fg"
      >
        <ChevronRight
          size={12}
          className={cn('shrink-0 transition-transform', expanded && 'rotate-90')}
        />
        <Brain size={12} className="shrink-0" />
        <span className="truncate">{streaming ? '正在思考…' : '思考过程'}</span>
        <span className="shrink-0 text-fg-muted/60">{text.length} 字</span>
      </button>

      {expanded && (
        <p className="max-h-64 overflow-y-auto whitespace-pre-wrap border-t border-border px-2.5 py-2 text-xs leading-relaxed text-fg-muted">
          {text}
        </p>
      )}
    </div>
  )
}

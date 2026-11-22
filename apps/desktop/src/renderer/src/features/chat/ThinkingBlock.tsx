import { useEffect, useRef, useState } from 'react'
import { Brain, ChevronRight } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useAppearanceStore } from '@renderer/stores/appearance'

interface ThinkingBlockProps {
  text: string
  /** 生成中时给出进行中的提示 */
  streaming?: boolean
}

/** 思考正文：外框与折叠交给调用方，这里只管内容与自动跟到最新 */
export function ThinkingBody({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const bodyRef = useRef<HTMLParagraphElement>(null)

  // 生成中始终看最新一段，否则一直在看开头
  useEffect(() => {
    if (!streaming) return
    const node = bodyRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [streaming, text])

  return (
    <p
      ref={bodyRef}
      className="max-h-64 overflow-y-auto whitespace-pre-wrap px-2.5 py-2 text-xs leading-relaxed text-fg-muted"
    >
      {text}
    </p>
  )
}

/**
 * 思考过程折叠块。
 * 生成中默认展开，方便看模型在推什么；这一轮结束后自动收起成一行。
 * 整块是否出现由外观设置里的开关决定。
 */
export function ThinkingBlock({ text, streaming = false }: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(streaming)
  const showReasoning = useAppearanceStore((state) => state.showReasoning)
  const bodyRef = useRef<HTMLParagraphElement>(null)

  // 生成状态变化时跟着走：开始时展开，结束时收起
  useEffect(() => {
    setExpanded(streaming)
  }, [streaming])

  // 展开时始终看最新一段，否则一直在看开头
  useEffect(() => {
    if (!expanded || !streaming) return
    const node = bodyRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [expanded, streaming, text])

  if (!showReasoning) return null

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
        <p
          ref={bodyRef}
          className="max-h-64 overflow-y-auto whitespace-pre-wrap border-t border-border px-2.5 py-2 text-xs leading-relaxed text-fg-muted"
        >
          {text}
        </p>
      )}
    </div>
  )
}

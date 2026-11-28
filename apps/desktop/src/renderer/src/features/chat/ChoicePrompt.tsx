import { useEffect, useState } from 'react'
import { Check, Compass } from 'lucide-react'
import type { ChoiceRequest } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

interface ChoicePromptProps {
  request: ChoiceRequest
  onRespond: (index: number | null) => void
}

/**
 * 计划模式下的候选方案。
 * 就列在对话流里，点一条即选定；选定后等待模型继续。
 */
export function ChoicePrompt({ request, onRespond }: ChoicePromptProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)

  // 数字直选、上下移动、回车确认、Esc 放弃；在输入框里打字时不抢按键
  useEffect(() => {
    function isTyping(target: EventTarget | null): boolean {
      const element = target as HTMLElement | null
      if (!element) return false
      const tag = element.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (isTyping(event.target)) return

      const digit = Number(event.key)
      if (Number.isInteger(digit) && digit >= 1 && digit <= request.options.length) {
        event.preventDefault()
        choose(digit - 1)
        return
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex(
          (current) => (current + step + request.options.length) % request.options.length
        )
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        choose(activeIndex)
        return
      }

      if (event.key === 'Escape') {
        event.preventDefault()
        onRespond(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })

  function choose(index: number): void {
    if (chosen !== null) return
    setChosen(index)
    onRespond(index)
  }

  return (
    <div className="rounded-card border border-border bg-surface-raised p-3">
      <div className="flex items-start gap-2">
        <Compass size={14} className="mt-0.5 shrink-0 text-violet-300" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-fg">{request.question}</p>
          {request.research && (
            <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-[11px] leading-snug text-fg-muted">
              {request.research}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        {request.options.map((option, index) => {
          const selected = chosen === index
          const dimmed = chosen !== null && !selected
          const recommended = request.recommendedIndex === index

          return (
            <button
              key={option.title}
              type="button"
              aria-label={`选择方案：${option.title}${recommended ? '（推荐）' : ''}`}
              aria-pressed={selected}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(index)}
              className={cn(
                'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                selected
                  ? 'border-primary/50 bg-primary/10'
                  : recommended
                    ? 'border-primary/30 hover:bg-surface-hover'
                    : 'border-border hover:bg-surface-hover',
                dimmed && 'opacity-40'
              )}
            >
              <span
                className={cn(
                  'mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[10px]',
                  selected
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border text-fg-muted'
                )}
              >
                {selected ? <Check size={9} /> : index + 1}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block text-xs text-fg">
                  {option.title}
                  {recommended && (
                    <span className="ml-1.5 rounded bg-primary/15 px-1 py-px align-middle text-[10px] leading-none text-primary">
                      推荐
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block whitespace-pre-wrap text-[11px] leading-snug text-fg-muted">
                  {option.summary}
                </span>
                {option.tradeoffs && option.tradeoffs.length > 0 && (
                  <span className="mt-1 block text-[11px] leading-snug text-fg-muted/80">
                    {option.tradeoffs.join(' · ')}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {request.recommendReason && (
        <p className="mt-1.5 text-[11px] leading-snug text-fg-muted/80">{request.recommendReason}</p>
      )}

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => onRespond(null)}
          className="rounded-md border border-border px-2.5 py-1 text-[11px] text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          都不合适
        </button>
      </div>
    </div>
  )
}

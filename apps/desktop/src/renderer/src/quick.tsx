import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CornerDownLeft, Send } from 'lucide-react'
import { BUILTIN_THEMES } from '@mini-coding/shared'
import { applyTheme } from './features/themes/applyTheme'
import { useAppearanceStore } from './stores/appearance'
import './styles/globals.css'

/**
 * 迷你输入框。
 * 它不自己发起生成，只把内容交给主窗口；会话、工具确认、流式输出都在主窗口里。
 */
function QuickInput() {
  const [value, setValue] = useState('')
  const [sending, setSending] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  const themes = useAppearanceStore((state) => state.themes)
  const themeId = useAppearanceStore((state) => state.themeId)
  const loadAppearance = useAppearanceStore((state) => state.load)

  useEffect(() => {
    void loadAppearance()
  }, [loadAppearance])

  // 弹窗沿用主窗口的配色，避免唤出来像另一个应用
  const theme = themes.find((item) => item.id === themeId) ?? BUILTIN_THEMES[0]
  useEffect(() => {
    applyTheme(theme, false)
  }, [theme])

  useEffect(() => {
    areaRef.current?.focus()
  }, [])

  // 每次重新唤出都清空上一次的内容并重新聚焦
  useEffect(() => {
    function handleFocus(): void {
      setValue('')
      areaRef.current?.focus()
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') void window.api.quick.hide()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  async function submit(): Promise<void> {
    const prompt = value.trim()
    if (!prompt || sending) return

    setSending(true)
    try {
      await window.api.quick.submit({ prompt })
      setValue('')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface-raised">
      {/* 无边框窗口靠这条拖动；输入区在下面，不受影响 */}
      <div
        className="flex h-7 shrink-0 items-center justify-between px-3 text-[11px] text-fg-muted"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        <span>快速输入 · 发给当前会话</span>
        <span className="flex items-center gap-1">
          <kbd className="rounded border border-border px-1">Esc</kbd>
          收起
        </span>
      </div>

      <div className="flex min-h-0 flex-1 items-end gap-2 px-3 pb-3">
        <textarea
          ref={areaRef}
          aria-label="快速输入"
          value={value}
          rows={2}
          placeholder="说点什么，Enter 发送"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void submit()
            }
          }}
          className="min-h-0 flex-1 resize-none rounded-md border border-border bg-overlay px-2 py-1.5 text-sm text-fg outline-none transition-colors focus:border-primary"
        />

        <button
          type="button"
          aria-label="发送"
          disabled={value.trim().length === 0 || sending}
          onClick={() => void submit()}
          className="mb-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-primary text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-fg-muted"
        >
          <Send size={14} />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 px-3 pb-2 text-[11px] text-fg-muted">
        <CornerDownLeft size={11} />
        Enter 发送 · Shift + Enter 换行
      </div>
    </div>
  )
}

const container = document.getElementById('root')

if (!container) {
  throw new Error('找不到 #root 挂载点')
}

createRoot(container).render(<QuickInput />)

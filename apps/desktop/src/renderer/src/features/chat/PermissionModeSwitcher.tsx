import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ListChecks, PencilLine, Shield, ShieldAlert } from 'lucide-react'
import { PERMISSION_MODES, permissionModeInfo, type PermissionMode } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'

/** 各模式的图标：一眼看出当前是不是「不用问」的状态 */
const MODE_ICONS: Record<PermissionMode, typeof Shield> = {
  ask: Shield,
  'auto-edit': PencilLine,
  plan: ListChecks,
  full: ShieldAlert
}

/** 当前模式在底栏的着色：放宽权限时要显眼 */
const MODE_TONE: Record<PermissionMode, string> = {
  ask: 'text-fg-muted hover:text-fg',
  'auto-edit': 'text-sky-300/90 hover:text-sky-200',
  plan: 'text-violet-300/90 hover:text-violet-200',
  full: 'text-amber-300 hover:text-amber-200'
}

/** Shift + Tab 按这个顺序循环 */
export function cyclePermissionMode(mode: PermissionMode): PermissionMode {
  const index = PERMISSION_MODES.findIndex((item) => item.id === mode)
  return PERMISSION_MODES[(index + 1) % PERMISSION_MODES.length].id
}

/**
 * 底栏常驻的权限模式开关。
 * 生成过程中也能切，切完对下一次工具调用立即生效。
 */
export function PermissionModeSwitcher() {
  const mode = useChatStore((state) => state.permissionMode)
  const setPermissionMode = useChatStore((state) => state.setPermissionMode)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  const info = permissionModeInfo(mode)
  const Icon = MODE_ICONS[mode]

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent): void {
      if (containerRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open])

  // 展开时键盘也要能选：数字直选、上下移动、回车确认、Esc 关闭
  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        return
      }

      const byNumber = PERMISSION_MODES.find((item) => item.shortcut === event.key)
      if (byNumber) {
        event.preventDefault()
        void setPermissionMode(byNumber.id)
        setOpen(false)
        return
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((current) => (current + step + PERMISSION_MODES.length) % PERMISSION_MODES.length)
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        void setPermissionMode(PERMISSION_MODES[activeIndex].id)
        setOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, activeIndex, setPermissionMode])

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => {
          setActiveIndex(Math.max(0, PERMISSION_MODES.findIndex((item) => item.id === mode)))
          setOpen((value) => !value)
        }}
        aria-label="切换权限模式"
        aria-expanded={open}
        title={`权限模式：${info.label}（Shift + Tab 循环切换）`}
        className={cn(
          'flex h-7 items-center gap-1 rounded-md px-1.5 text-body-sm transition-colors',
          MODE_TONE[mode],
          open && 'bg-surface-hover'
        )}
      >
        <Icon size={12} className="shrink-0" />
        <span className="max-w-[120px] truncate">{info.label}</span>
        <ChevronDown size={11} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="权限模式"
          className="absolute bottom-full right-0 z-50 mb-1 w-[320px] rounded-card border border-border bg-overlay py-1 shadow-xl"
        >
          {PERMISSION_MODES.map((item, index) => {
            const active = item.id === mode
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  void setPermissionMode(item.id)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full items-start gap-2 px-3 py-2 text-left transition-colors',
                  active ? 'bg-primary/15' : index === activeIndex ? 'bg-surface-hover' : ''
                )}
              >
                <Check
                  size={11}
                  className={cn('mt-1 shrink-0', active ? 'opacity-100 text-primary' : 'opacity-0')}
                />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-body-sm', active ? 'text-fg' : 'text-fg-muted')}>
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-meta leading-snug text-fg-muted/80">
                    {item.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useLayoutStore } from '@renderer/stores/layout'
// 与打包使用的图标同源：build/icon.png 由 diagram.svg 生成
import appIcon from '../../../../build/icon.png'

/** 自实现标题栏：无边框窗口的拖拽区与窗口控制按钮 */
export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false)
  const settingsVisible = useLayoutStore((state) => state.settingsVisible)

  useEffect(() => {
    void window.api.window.isMaximized().then(setIsMaximized)
    return window.api.window.onMaximizedChanged(setIsMaximized)
  }, [])

  return (
    // z 高于设置弹窗：弹窗打开时标题栏同样被压暗，但拖拽与窗口按钮仍然可用
    <header className="app-drag relative z-40 flex h-10 shrink-0 select-none items-center justify-between border-b border-border bg-surface pl-3">
      {settingsVisible && (
        <div className="pointer-events-none absolute inset-0 bg-black/40" aria-hidden="true" />
      )}

      <div className="flex items-center gap-2">
        <img src={appIcon} alt="" aria-hidden="true" className="h-6 w-6 shrink-0" />
        <span className="text-body font-medium">mini-coding</span>
      </div>

      <div className="app-no-drag flex h-full items-stretch">
        <TitleBarButton label="最小化" onClick={() => window.api.window.minimize()}>
          <Minus size={14} />
        </TitleBarButton>
        <TitleBarButton
          label={isMaximized ? '还原' : '最大化'}
          onClick={() => window.api.window.toggleMaximize()}
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </TitleBarButton>
        <TitleBarButton label="关闭" danger onClick={() => window.api.window.close()}>
          <X size={14} />
        </TitleBarButton>
      </div>
    </header>
  )
}

interface TitleBarButtonProps {
  label: string
  danger?: boolean
  onClick: () => void
  children: ReactNode
}

function TitleBarButton({ label, danger, onClick, children }: TitleBarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'grid w-11 place-items-center text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg',
        danger && 'hover:bg-red-600 hover:text-white'
      )}
    >
      {children}
    </button>
  )
}

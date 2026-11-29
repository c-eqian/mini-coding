import type { ReactNode } from 'react'

interface PanelHeaderProps {
  title: string
  children?: ReactNode
}

/** 面板头部：统一标题字号与右侧操作区 */
export function PanelHeader({ title, children }: PanelHeaderProps) {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
      <span className="text-body-sm font-medium tracking-wide text-fg-muted">{title}</span>
      {children}
    </div>
  )
}

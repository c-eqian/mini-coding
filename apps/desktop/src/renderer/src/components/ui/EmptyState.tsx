import type { LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
}

/** 空状态占位：统一各面板的“暂无内容”表现 */
export function EmptyState({ icon: Icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
      <div className="grid h-10 w-10 place-items-center rounded-full bg-surface-hover text-fg-muted">
        <Icon size={18} />
      </div>
      <p className="text-body font-medium">{title}</p>
      <p className="max-w-[280px] text-body-sm leading-relaxed text-fg-muted">{description}</p>
    </div>
  )
}

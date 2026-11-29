import { Sparkles } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import type { SlashEntry } from './commands'

interface SlashMenuProps {
  entries: SlashEntry[]
  activeIndex: number
  /** 已选中的技能，用于在面板里标出「已选」 */
  selectedSkillIds: string[]
  onPick: (entry: SlashEntry) => void
  onHover: (index: number) => void
}

/** `/` 面板：浮在输入框上方，方向键选择，回车执行命令或选中技能 */
export function SlashMenu({
  entries,
  activeIndex,
  selectedSkillIds,
  onPick,
  onHover
}: SlashMenuProps) {
  if (entries.length === 0) {
    return (
      <div className="absolute bottom-full left-0 right-0 mb-2 rounded-card border border-border bg-overlay px-3 py-2 text-body-sm text-fg-muted shadow-lg">
        没有匹配的命令或技能
      </div>
    )
  }

  return (
    <div
      role="listbox"
      aria-label="命令面板"
      className="absolute bottom-full left-0 right-0 mb-2 max-h-72 overflow-y-auto rounded-card border border-border bg-overlay shadow-lg"
    >
      {entries.map((entry, index) => (
        <button
          key={entry.key}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          onMouseEnter={() => onHover(index)}
          onClick={() => onPick(entry)}
          className={cn(
            'flex w-full items-baseline gap-2 px-3 py-2 text-left text-body-sm transition-colors',
            index === activeIndex ? 'bg-surface-hover text-fg' : 'text-fg-muted'
          )}
        >
          {entry.kind === 'skill' && <Sparkles size={12} className="shrink-0 self-center" />}

          <span className={cn('shrink-0 font-mono text-fg')}>{entry.name}</span>

          <span className="min-w-0 flex-1 truncate">{entry.description}</span>

          {entry.kind === 'skill' && (
            <span className="shrink-0 rounded bg-surface px-1 py-0.5 text-meta text-fg-muted">
              {selectedSkillIds.includes(entry.skill.id) ? '已选' : '技能'}
            </span>
          )}

          {entry.kind === 'plugin-command' && (
            <span className="shrink-0 rounded bg-surface px-1 py-0.5 text-meta text-fg-muted">
              插件
            </span>
          )}

          {entry.kind === 'command' && entry.usage && (
            <span className="shrink-0 font-mono text-meta text-fg-muted/70">{entry.usage}</span>
          )}
        </button>
      ))}
    </div>
  )
}

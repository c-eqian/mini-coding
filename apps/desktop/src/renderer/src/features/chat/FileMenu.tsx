import { FileText, Folder, FolderOpen } from 'lucide-react'
import type { WorkspaceEntry } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

interface FileMenuProps {
  entries: WorkspaceEntry[]
  activeIndex: number
  /** 没结果、没项目或还在读取时的一句话说明 */
  emptyHint: string
  onPick: (entry: WorkspaceEntry) => void
  onHover: (index: number) => void
}

/** `@` 面板：列出匹配的文件与目录；选目录进入下一层，选文件插入引用 */
export function FileMenu({ entries, activeIndex, emptyHint, onPick, onHover }: FileMenuProps) {
  if (entries.length === 0) {
    return (
      <div
        role="status"
        aria-label="文件面板"
        className="absolute bottom-full left-0 right-0 mb-2 rounded-card border border-border bg-overlay px-3 py-2 text-body-sm text-fg-muted shadow-lg"
      >
        {emptyHint}
      </div>
    )
  }

  return (
    <div
      role="listbox"
      aria-label="文件面板"
      className="absolute bottom-full left-0 right-0 mb-2 max-h-72 overflow-y-auto rounded-card border border-border bg-overlay shadow-lg"
    >
      {entries.map((entry, index) => {
        const isDir = entry.type === 'dir'
        const Icon = entry.path === '..' ? FolderOpen : isDir ? Folder : FileText

        return (
          <button
            key={entry.path}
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
            <Icon size={12} className="shrink-0 self-center" />
            <span className="shrink-0 font-mono text-fg">
              {entry.name}
              {isDir ? '/' : ''}
            </span>
            <span className="min-w-0 flex-1 truncate">{entry.directory}</span>
          </button>
        )
      })}
    </div>
  )
}

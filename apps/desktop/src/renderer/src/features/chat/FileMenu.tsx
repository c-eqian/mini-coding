import { FileText } from 'lucide-react'
import type { WorkspaceFile } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

interface FileMenuProps {
  files: WorkspaceFile[]
  activeIndex: number
  /** 没结果、没项目或还在读取时的一句话说明 */
  emptyHint: string
  onPick: (file: WorkspaceFile) => void
  onHover: (index: number) => void
}

/** `@` 面板：列出匹配的工作区文件，选中后把相对路径插进输入框 */
export function FileMenu({ files, activeIndex, emptyHint, onPick, onHover }: FileMenuProps) {
  if (files.length === 0) {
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
      {files.map((file, index) => (
        <button
          key={file.path}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          onMouseEnter={() => onHover(index)}
          onClick={() => onPick(file)}
          className={cn(
            'flex w-full items-baseline gap-2 px-3 py-2 text-left text-body-sm transition-colors',
            index === activeIndex ? 'bg-surface-hover text-fg' : 'text-fg-muted'
          )}
        >
          <FileText size={12} className="shrink-0 self-center" />
          <span className="shrink-0 font-mono text-fg">{file.name}</span>
          <span className="min-w-0 flex-1 truncate">{file.directory}</span>
        </button>
      ))}
    </div>
  )
}

import { useState } from 'react'
import { ChevronRight, FilePen } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { useLayoutStore } from '@renderer/stores/layout'
import { usePreviewStore } from '@renderer/stores/preview'
import { useProjectStore } from '@renderer/stores/project'
import { fileNameOf, type ChangedFile, type TurnChanges } from './turnChanges'

interface TurnSummaryProps {
  changes: TurnChanges
}

/**
 * 回答下方的「本轮改动」。
 * 重点不是过程，而是结论：这一轮到底改了哪些文件、动了多少行、跑了什么命令。
 * 文件名可点，右侧展开这个文件的差异。
 */
export function TurnSummary({ changes }: TurnSummaryProps) {
  const openDiff = usePreviewStore((state) => state.openDiff)
  const setChangesVisible = useLayoutStore((state) => state.setChangesVisible)
  // 有会话时按会话所属项目定位；避免左侧选中别的项目时 diff 用错根目录
  const sessionId = useChatStore((state) => state.sessionId)
  const sessionProjectId = useChatStore((state) => state.projectId)
  const activeProjectId = useProjectStore((state) => state.activeProjectId)
  const targetProjectId = sessionId ? sessionProjectId : activeProjectId
  const workspaceRoot = useProjectStore((state) => {
    if (!targetProjectId) return null
    return state.projects.find((item) => item.id === targetProjectId)?.path ?? null
  })

  // 文件多的时候先收起来，只留一行总账
  const [open, setOpen] = useState(changes.files.length <= 5)

  const added = changes.files.reduce((sum, file) => sum + file.added, 0)
  const removed = changes.files.reduce((sum, file) => sum + file.removed, 0)
  const failedCommands = changes.commands.filter((command) => command.failed).length

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border bg-surface-raised/50">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? '收起本轮改动' : '展开本轮改动'}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
      >
        <ChevronRight
          size={12}
          className={cn('shrink-0 transition-transform', open && 'rotate-90')}
        />
        <FilePen size={12} className="shrink-0" />
        <span className="shrink-0">本轮改动</span>

        {changes.files.length > 0 && (
          <span className="shrink-0">
            · {changes.files.length} 个文件{' '}
            {added > 0 && <span className="text-emerald-400">+{added}</span>}
            {added > 0 && removed > 0 && ' '}
            {removed > 0 && <span className="text-red-400">-{removed}</span>}
          </span>
        )}

        <span className="ml-auto flex shrink-0 items-center gap-2">
          {changes.commands.length > 0 && (
            <span className={failedCommands > 0 ? 'text-amber-400' : undefined}>
              执行 {changes.commands.length} 条命令
              {failedCommands > 0 && ` · ${failedCommands} 条失败`}
            </span>
          )}
        </span>
      </button>

      {open && (
        <div className="space-y-1 border-t border-border px-2.5 py-2">
          {changes.files.map((file) => (
            <FileRow
              key={file.path}
              file={file}
              onOpen={
                workspaceRoot
                  ? () => {
                      // Git 改动面板占着右栏时先让位，否则 diff 会被它挡住
                      setChangesVisible(false)
                      openDiff(file.path, workspaceRoot)
                    }
                  : undefined
              }
            />
          ))}

          {changes.commands.length > 0 && (
            <div className="space-y-0.5 pt-1">
              {changes.commands.map((command, index) => (
                <p
                  key={index}
                  title={command.command}
                  className={cn(
                    'truncate font-mono text-meta',
                    command.failed ? 'text-red-400' : 'text-fg-muted/70'
                  )}
                >
                  {command.failed ? '✗' : '›'} {command.command}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** 一个改过的文件；能预览时整行可点，否则只是列表项 */
function FileRow({ file, onOpen }: { file: ChangedFile; onOpen?: () => void }) {
  const content = (
    <>
      <span className="min-w-0 flex-1 truncate font-mono text-fg-muted">
        {fileNameOf(file.path)}
      </span>
      <span className="shrink-0 tabular-nums">
        {file.added > 0 && <span className="text-emerald-400">+{file.added}</span>}
        {file.added > 0 && file.removed > 0 && ' '}
        {file.removed > 0 && <span className="text-red-400">-{file.removed}</span>}
      </span>
    </>
  )

  const className = 'flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-meta'

  if (!onOpen) {
    return (
      <div title={file.path} className={className}>
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      title={file.path}
      className={cn(className, 'transition-colors hover:bg-surface-hover')}
    >
      {content}
    </button>
  )
}

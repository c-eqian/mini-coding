import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { ChevronRight, FolderOpen, MessageSquare, Plus, Search, X } from 'lucide-react'
import type { Project, Session } from '@mini-coding/shared'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { PanelHeader } from '@renderer/components/ui/PanelHeader'
import { cn } from '@renderer/lib/cn'
import { formatRelativeTime } from '@renderer/lib/time'
import { useChatStore } from '@renderer/stores/chat'
import { useProjectStore } from '@renderer/stores/project'

/** 左侧栏：项目列表，展开后是各项目下的会话 */
export function SessionSidebar() {
  const {
    projects,
    sessions,
    activeProjectId,
    expandedProjectIds,
    selectProject,
    toggleExpanded,
    createProject,
    removeProject,
    startSession,
    refresh
  } = useProjectStore()

  const activeSessionId = useChatStore((state) => state.sessionId)
  const messageCount = useChatStore((state) => state.messages.length)
  const [query, setQuery] = useState('')

  // 消息有增减就重载会话列表，让「上次活跃」时间与排序保持最新
  useEffect(() => {
    void refresh()
  }, [messageCount, refresh])

  const keyword = query.trim().toLowerCase()
  const matchesTitle = (session: Session): boolean =>
    keyword.length === 0 || session.title.toLowerCase().includes(keyword)

  const visibleLoose = sessions.filter(
    (session) => session.projectId === null && matchesTitle(session)
  )

  const visibleProjects = useMemo(
    () =>
      projects
        .map((project) => ({
          project,
          // 只有展开的项目才需要渲染其会话
          sessions:
            keyword.length === 0 && !expandedProjectIds.includes(project.id)
              ? []
              : sessions.filter(
                  (session) => session.projectId === project.id && matchesTitle(session)
                )
        }))
        .filter(
          (entry) =>
            keyword.length === 0 ||
            entry.project.name.toLowerCase().includes(keyword) ||
            entry.sessions.length > 0
        ),
    // matchesTitle 只依赖 keyword
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, sessions, expandedProjectIds, keyword]
  )

  const empty = projects.length === 0 && visibleLoose.length === 0 && keyword.length === 0

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="项目">
        <button
          type="button"
          aria-label="添加项目"
          title="添加项目"
          onClick={() => void createProject()}
          className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          <Plus size={14} />
        </button>
      </PanelHeader>

      <div className="px-3 py-2">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5">
          <Search size={13} className="shrink-0 text-fg-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索会话"
            className="w-full bg-transparent text-body-sm outline-none placeholder:text-fg-muted"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {empty ? (
          <EmptyState
            icon={FolderOpen}
            title="还没有项目"
            description="点右上角的 + 添加一个本地目录。"
          />
        ) : (
          <div className="space-y-1">
            {visibleProjects.map(({ project, sessions: projectSessions }) => (
              <ProjectGroup
                key={project.id}
                project={project}
                sessions={projectSessions}
                expanded={keyword.length > 0 || expandedProjectIds.includes(project.id)}
                active={activeProjectId === project.id}
                activeSessionId={activeSessionId}
                onSelect={() => void selectProject(project.id)}
                onToggle={() => toggleExpanded(project.id)}
                onNewSession={() => void startSession()}
                onRemove={() => void removeProject(project.id)}
              />
            ))}

            {visibleLoose.length > 0 && (
              <div className="pt-1">
                <p className="px-2 py-1 text-meta text-fg-muted">未归档</p>
                {visibleLoose.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    active={session.id === activeSessionId}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface ProjectGroupProps {
  project: Project
  sessions: Session[]
  expanded: boolean
  active: boolean
  activeSessionId: string | null
  onSelect: () => void
  onToggle: () => void
  onNewSession: () => void
  onRemove: () => void
}

function ProjectGroup({
  project,
  sessions,
  expanded,
  active,
  activeSessionId,
  onSelect,
  onToggle,
  onNewSession,
  onRemove
}: ProjectGroupProps) {
  const [confirming, setConfirming] = useState(false)

  return (
    <div onMouseLeave={() => setConfirming(false)}>
      <div
        className={cn(
          'group flex items-center gap-1 rounded-md px-1.5 py-1 text-body-sm transition-colors',
          active ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:bg-surface-hover'
        )}
      >
        <button
          type="button"
          aria-label={expanded ? '收起项目' : '展开项目'}
          onClick={onToggle}
          className="grid h-4 w-4 shrink-0 place-items-center"
        >
          <ChevronRight size={12} className={cn('transition-transform', expanded && 'rotate-90')} />
        </button>

        <button
          type="button"
          onClick={onSelect}
          title={project.path}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <FolderOpen size={12} className="shrink-0" />
          <span className="truncate">{project.name}</span>
        </button>

        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            aria-label="新建会话"
            title="新建会话"
            onClick={onNewSession}
            className="grid h-5 w-5 place-items-center rounded hover:bg-surface"
          >
            <Plus size={12} />
          </button>

          {confirming ? (
            <button
              type="button"
              onClick={onRemove}
              className="rounded px-1 text-meta text-red-400 hover:bg-red-500/10"
            >
              确认删除
            </button>
          ) : (
            <button
              type="button"
              aria-label="移除项目"
              title="移除项目（连同其下会话）"
              onClick={() => setConfirming(true)}
              className="grid h-5 w-5 place-items-center rounded hover:bg-surface"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-0.5 space-y-0.5">
          {sessions.length === 0 ? (
            <p className="px-2 py-1 pl-7 text-meta text-fg-muted/70">还没有会话</p>
          ) : (
            sessions.map((session) => (
              <SessionRow key={session.id} session={session} active={session.id === activeSessionId} />
            ))
          )}
        </div>
      )}
    </div>
  )
}

interface SessionRowProps {
  session: Session
  active: boolean
}

function SessionRow({ session, active }: SessionRowProps) {
  const { openSession, renameSession, removeSession } = useProjectStore()
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)

  function commitRename(value: string): void {
    const title = value.trim()
    setRenaming(false)
    if (title && title !== session.title) void renameSession(session.id, title)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') commitRename(event.currentTarget.value)
    if (event.key === 'Escape') setRenaming(false)
  }

  if (renaming) {
    return (
      <div className="px-1.5 pl-7">
        <input
          autoFocus
          defaultValue={session.title}
          onBlur={(event) => commitRename(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
          className="w-full rounded border border-primary bg-surface px-1.5 py-0.5 text-body-sm outline-none"
        />
      </div>
    )
  }

  return (
    <div
      onMouseLeave={() => setConfirming(false)}
      className={cn(
        'group flex items-center gap-1 rounded-md py-1 pl-7 pr-1.5 text-body-sm transition-colors',
        active ? 'bg-primary/15 text-fg' : 'text-fg-muted hover:bg-surface-hover'
      )}
    >
      <button
        type="button"
        onClick={() => void openSession(session)}
        onDoubleClick={() => setRenaming(true)}
        title={session.title}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        <MessageSquare size={11} className="shrink-0" />
        <span className="truncate">{session.title}</span>
      </button>

      <div className="relative flex shrink-0 items-center justify-end">
        <span
          title={new Date(session.updatedAt).toLocaleString()}
          className="text-meta text-fg-muted/60 tabular-nums transition-opacity group-hover:opacity-0"
        >
          {formatRelativeTime(session.updatedAt)}
        </span>

        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
          {confirming ? (
            <button
              type="button"
              onClick={() => void removeSession(session.id, session.projectId)}
              className="rounded px-1 text-meta text-red-400 hover:bg-red-500/10"
            >
              确认删除
            </button>
          ) : (
            <button
              type="button"
              aria-label="删除会话"
              title="删除会话"
              onClick={() => setConfirming(true)}
              className="grid h-5 w-5 place-items-center rounded hover:bg-surface"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

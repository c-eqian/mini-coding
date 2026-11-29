import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDown,
  ArrowUp,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Undo2,
  X
} from 'lucide-react'
import type { GitFileStatus } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { ConfirmDialog } from '@renderer/components/ui/ConfirmDialog'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { useGitStore } from '@renderer/stores/git'
import { useLayoutStore } from '@renderer/stores/layout'
import { useProjectStore } from '@renderer/stores/project'
import { DiffView } from './DiffView'

const PANEL_WIDTH = 420

/** 状态字母的配色，沿用 git 里常见的记法 */
const CODE_STYLES: Record<string, string> = {
  M: 'text-amber-400',
  A: 'text-emerald-400',
  D: 'text-red-400',
  R: 'text-sky-400',
  C: 'text-sky-400',
  U: 'text-red-400',
  '?': 'text-fg-muted'
}

/** 右侧改动面板：暂存区 / 工作区两个列表，选中文件后展示差异 */
export function ChangesPanel() {
  const projects = useProjectStore((state) => state.projects)
  const activeProjectId = useProjectStore((state) => state.activeProjectId)
  const toggleChanges = useLayoutStore((state) => state.toggleChanges)

  const state = useGitStore((store) => store.state)
  const loading = useGitStore((store) => store.loading)
  const busy = useGitStore((store) => store.busy)
  const selection = useGitStore((store) => store.selection)
  const diff = useGitStore((store) => store.diff)
  const diffLoading = useGitStore((store) => store.diffLoading)
  const notice = useGitStore((store) => store.notice)
  const setNotice = useGitStore((store) => store.setNotice)
  const refresh = useGitStore((store) => store.refresh)
  const select = useGitStore((store) => store.select)
  const commit = useGitStore((store) => store.commit)
  const sync = useGitStore((store) => store.sync)

  const [message, setMessage] = useState('')

  const projectPath = projects.find((item) => item.id === activeProjectId)?.path ?? null

  // 面板打开时按当前项目对齐一次
  useEffect(() => {
    void refresh(projectPath)
  }, [projectPath, refresh])

  const staged = state?.staged ?? []
  const unstaged = state?.unstaged ?? []
  const canCommit = staged.length > 0 && message.trim().length > 0 && busy === null

  async function handleCommit(): Promise<void> {
    if (!canCommit) return
    const ok = await commit(message.trim())
    if (ok) setMessage('')
  }

  return (
    <motion.aside
      role="complementary"
      aria-label="改动"
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: PANEL_WIDTH, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="flex shrink-0 flex-col overflow-hidden border-l border-border bg-surface-raised"
    >
      <div className="flex h-full min-h-0 flex-col" style={{ width: PANEL_WIDTH }}>
        <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <GitBranch size={13} className="shrink-0 text-fg-muted" />
            <span className="truncate text-body-sm font-medium">{state?.branch ?? '改动'}</span>
            {state?.upstream && (
              <span className="shrink-0 truncate text-meta text-fg-muted">{state.upstream}</span>
            )}
            {state && (state.ahead > 0 || state.behind > 0) && (
              <span className="shrink-0 text-meta text-fg-muted">
                ↑{state.ahead} ↓{state.behind}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <HeaderButton
              label="刷新改动"
              disabled={busy !== null || !projectPath}
              onClick={() => void refresh(projectPath)}
            >
              <RefreshCw size={13} className={cn(loading && 'animate-spin')} />
            </HeaderButton>
            <HeaderButton
              label="拉取"
              disabled={busy !== null || !state?.isRepo || state?.upstream === null}
              onClick={() => void sync('pull')}
            >
              {busy === 'pull' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ArrowDown size={13} />
              )}
            </HeaderButton>
            <HeaderButton
              label="推送"
              disabled={busy !== null || !state?.isRepo || state?.upstream === null}
              onClick={() => void sync('push')}
            >
              {busy === 'push' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ArrowUp size={13} />
              )}
            </HeaderButton>
            <HeaderButton label="关闭改动面板" onClick={toggleChanges}>
              <X size={14} />
            </HeaderButton>
          </div>
        </header>

        {!projectPath ? (
          <EmptyState
            icon={GitBranch}
            title="还没有选择项目"
            description="先从左侧选择项目。"
          />
        ) : !state && loading ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-body-sm text-fg-muted">
            <Loader2 size={14} className="animate-spin" />
            正在读取…
          </div>
        ) : !state ? (
          <EmptyState icon={GitBranch} title="读取失败" description="稍后点刷新重试。" />
        ) : !state.isRepo ? (
          // 不是仓库属于常见情况，给一句说明而不是弹错误
          <EmptyState
            icon={GitBranch}
            title="这个目录还不是 git 仓库"
            description={`${state.error ?? '无法读取仓库状态'}。执行 git init 后刷新即可。`}
          />
        ) : (
          <>
            <div className="shrink-0 border-b border-border p-3">
              <textarea
                aria-label="提交信息"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void handleCommit()
                }}
                rows={2}
                placeholder="提交信息（Ctrl + Enter 提交）"
                className="w-full resize-none rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm text-fg outline-none transition-colors focus:border-primary"
              />

              <div className="mt-2 flex items-center justify-between">
                <span className="text-meta text-fg-muted">
                  已暂存 {staged.length} 个文件
                  {unstaged.length > 0 && ` · 未暂存 ${unstaged.length} 个`}
                </span>
                <button
                  type="button"
                  disabled={!canCommit}
                  onClick={() => void handleCommit()}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-body-sm transition-opacity',
                    canCommit
                      ? 'bg-primary text-primary-fg hover:opacity-90'
                      : 'cursor-not-allowed bg-surface-hover text-fg-muted'
                  )}
                >
                  {busy === 'commit' ? '提交中…' : '提交'}
                </button>
              </div>
            </div>

            {notice && (
              <div
                className={cn(
                  'flex shrink-0 items-start gap-2 border-b border-border px-3 py-2 text-meta leading-relaxed',
                  notice.kind === 'error' ? 'text-red-400' : 'text-fg-muted'
                )}
              >
                <span className="min-w-0 flex-1 break-words">{notice.text}</span>
                <button
                  type="button"
                  aria-label="关闭提示"
                  onClick={() => setNotice(null)}
                  className="shrink-0 text-fg-muted transition-colors hover:text-fg"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto border-b border-border">
              {staged.length === 0 && unstaged.length === 0 ? (
                <p className="px-3 py-4 text-body-sm text-fg-muted">工作区是干净的，没有需要提交的改动。</p>
              ) : (
                <>
                  {staged.length > 0 && (
                    <FileSection title="暂存区" files={staged} staged />
                  )}
                  {unstaged.length > 0 && <FileSection title="工作区" files={unstaged} staged={false} />}
                </>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              {selection ? (
                <>
                  <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
                    <span className="truncate text-meta text-fg-muted" title={selection.path}>
                      {selection.path}
                      <span className="ml-1 text-fg-muted/60">
                        {selection.staged ? '已暂存' : '工作区'}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label="关闭差异"
                      onClick={() => void select(null)}
                      className="shrink-0 text-fg-muted transition-colors hover:text-fg"
                    >
                      <X size={12} />
                    </button>
                  </div>

                  {diffLoading ? (
                    <div className="flex flex-1 items-center justify-center gap-2 text-body-sm text-fg-muted">
                      <Loader2 size={14} className="animate-spin" />
                      正在读取差异…
                    </div>
                  ) : diff ? (
                    <DiffView diff={diff} />
                  ) : (
                    <p className="px-3 py-4 text-body-sm text-fg-muted">没有可展示的差异。</p>
                  )}
                </>
              ) : (
                <p className="px-3 py-4 text-meta text-fg-muted">点上面的文件查看差异。</p>
              )}
            </div>
          </>
        )}
      </div>
    </motion.aside>
  )
}

interface FileSectionProps {
  title: string
  files: GitFileStatus[]
  staged: boolean
}

/** 暂存区 / 工作区列表，逐行提供暂存、取消暂存与丢弃 */
function FileSection({ title, files, staged }: FileSectionProps) {
  const selection = useGitStore((store) => store.selection)
  const busy = useGitStore((store) => store.busy)
  const select = useGitStore((store) => store.select)
  const stage = useGitStore((store) => store.stage)
  const unstage = useGitStore((store) => store.unstage)
  const discard = useGitStore((store) => store.discard)

  const [pendingDiscard, setPendingDiscard] = useState<GitFileStatus | null>(null)

  return (
    <section>
      <p className="sticky top-0 z-10 bg-surface-raised px-3 py-1 text-meta text-fg-muted">
        {title} · {files.length}
      </p>

      {files.map((file) => {
        const code = staged ? file.indexStatus : file.worktreeStatus
        const active = selection?.path === file.path && selection.staged === staged

        return (
          <div
            key={`${title}:${file.path}`}
            className={cn(
              'flex items-center gap-2 px-3 py-1 text-body-sm',
              active ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:bg-surface-hover/60'
            )}
          >
            <span className={cn('w-3 shrink-0 text-center font-mono', CODE_STYLES[code])}>
              {code}
            </span>

            <button
              type="button"
              aria-label={`查看差异 ${file.path}`}
              title={file.originalPath ? `${file.originalPath} → ${file.path}` : file.path}
              onClick={() => void select({ path: file.path, staged })}
              className="min-w-0 flex-1 truncate text-left"
            >
              {file.path}
            </button>

            {staged ? (
              <button
                type="button"
                aria-label={`取消暂存 ${file.path}`}
                title="取消暂存"
                disabled={busy !== null}
                onClick={() => void unstage([file.path])}
                className="shrink-0 text-fg-muted transition-colors hover:text-fg disabled:opacity-40"
              >
                <Undo2 size={12} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  aria-label={`丢弃改动 ${file.path}`}
                  title="丢弃改动"
                  disabled={busy !== null}
                  onClick={() => setPendingDiscard(file)}
                  className="shrink-0 text-fg-muted transition-colors hover:text-red-400 disabled:opacity-40"
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  type="button"
                  aria-label={`暂存 ${file.path}`}
                  title="暂存"
                  disabled={busy !== null}
                  onClick={() => void stage([file.path])}
                  className="shrink-0 text-fg-muted transition-colors hover:text-fg disabled:opacity-40"
                >
                  <Plus size={12} />
                </button>
              </>
            )}
          </div>
        )
      })}

      {pendingDiscard && (
        <ConfirmDialog
          title="丢弃改动"
          description={`${pendingDiscard.path} 会被还原到上一次提交的内容，未跟踪的文件会被直接删除，这个操作不可撤销。`}
          confirmLabel="丢弃"
          destructive
          onCancel={() => setPendingDiscard(null)}
          onConfirm={() => {
            const path = pendingDiscard.path
            setPendingDiscard(null)
            void discard([path])
          }}
        />
      )}
    </section>
  )
}

interface HeaderButtonProps {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}

function HeaderButton({ label, disabled, onClick, children }: HeaderButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

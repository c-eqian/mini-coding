import { useEffect, useState } from 'react'
import { Brain, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useMemoryStore } from '@renderer/stores/memory'
import { useProjectStore } from '@renderer/stores/project'

/** 设置页「记忆」tab：按项目查看、编辑、删除与关闭自动沉淀 */
export function MemorySettings() {
  const activeProjectPath = useProjectStore(
    (state) => state.projects.find((item) => item.id === state.activeProjectId)?.path ?? null
  )

  const view = useMemoryStore((store) => store.view)
  const draft = useMemoryStore((store) => store.draft)
  const loading = useMemoryStore((store) => store.loading)
  const busy = useMemoryStore((store) => store.busy)
  const notice = useMemoryStore((store) => store.notice)
  const load = useMemoryStore((store) => store.load)
  const setDraft = useMemoryStore((store) => store.setDraft)
  const save = useMemoryStore((store) => store.save)
  const setEnabled = useMemoryStore((store) => store.setEnabled)
  const removeEntry = useMemoryStore((store) => store.removeEntry)
  const addEntry = useMemoryStore((store) => store.addEntry)
  const clear = useMemoryStore((store) => store.clear)
  const reveal = useMemoryStore((store) => store.reveal)

  /** 待追加的一条 */
  const [newEntry, setNewEntry] = useState('')

  useEffect(() => {
    void load(activeProjectPath)
  }, [load, activeProjectPath])

  /** 直接追加一条，不必去改原文 */
  async function submitEntry(): Promise<void> {
    const text = newEntry.trim()
    if (!text) return
    // 重复的条目不会被写入，这时保留输入让用户改
    if (await addEntry(text)) setNewEntry('')
  }

  if (!activeProjectPath) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center">
        <Brain size={18} className="text-fg-muted" />
        <p className="text-body">还没有选择项目</p>
        <p className="max-w-[320px] text-body-sm leading-relaxed text-fg-muted">
          记忆按项目存放，先选一个项目。
        </p>
      </div>
    )
  }

  const entries = view?.entries ?? []
  const dirty = draft !== (view?.content ?? '')

  return (
    <div className="space-y-4">
      <section className="flex items-start justify-between gap-3 rounded-card border border-border bg-surface p-3">
        <div className="min-w-0">
          <p className="text-body">自动沉淀项目记忆</p>
          <p className="mt-0.5 text-body-sm leading-relaxed text-fg-muted">
            每轮结束后沉淀约定到{' '}
            <span className="font-mono">.mini-coding/memory.md</span>，并注入提示。
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={view?.enabled ?? false}
          aria-label="自动沉淀记忆"
          disabled={!view || busy}
          onClick={() => void setEnabled(!view?.enabled)}
          className={cn(
            'relative mt-0.5 h-4 w-8 shrink-0 rounded-full transition-colors disabled:opacity-40',
            view?.enabled ? 'bg-primary' : 'bg-surface-hover'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
              view?.enabled ? 'left-4' : 'left-0.5'
            )}
          />
        </button>
      </section>

      <section className="space-y-2 rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-body-sm text-fg-muted">
            {loading ? '正在读取…' : `已有 ${entries.length} 条记忆`}
          </p>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void reveal()}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              <FolderOpen size={11} />
              打开文件
            </button>
            <button
              type="button"
              disabled={busy || entries.length === 0}
              onClick={() => void clear()}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
            >
              <Trash2 size={11} />
              清空
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            aria-label="新增记忆"
            value={newEntry}
            disabled={busy}
            placeholder="记一条约定，回车添加"
            onChange={(event) => setNewEntry(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submitEntry()
            }}
            className="min-w-0 flex-1 rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary disabled:opacity-40"
          />
          <button
            type="button"
            aria-label="添加记忆"
            disabled={busy || newEntry.trim().length === 0}
            onClick={() => void submitEntry()}
            className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
          >
            <Plus size={11} />
            添加
          </button>
        </div>

        {entries.length === 0 ? (
          <p className="rounded bg-overlay px-2 py-3 text-meta leading-relaxed text-fg-muted">
            还没有沉淀内容。
          </p>
        ) : (
          <ul className="space-y-1">
            {entries.map((entry) => (
              <li
                key={entry}
                className="flex items-start gap-2 rounded bg-overlay px-2 py-1.5 text-meta leading-relaxed text-fg-muted"
              >
                <span className="min-w-0 flex-1 break-words">{entry}</span>
                <button
                  type="button"
                  aria-label={`删除记忆 ${entry}`}
                  title="删除这一条"
                  disabled={busy}
                  onClick={() => void removeEntry(entry)}
                  className="shrink-0 text-fg-muted transition-colors hover:text-red-400 disabled:opacity-40"
                >
                  <Trash2 size={11} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-body-sm text-fg-muted">直接编辑原文</span>
          <div className="flex items-center gap-2">
            {dirty && <span className="text-meta text-amber-400">有未保存的改动</span>}
            <button
              type="button"
              aria-label="保存记忆"
              disabled={busy || !dirty}
              onClick={() => void save()}
              className={cn(
                'rounded-md px-2.5 py-1 text-body-sm transition-opacity',
                !busy && dirty
                  ? 'bg-primary text-primary-fg hover:opacity-90'
                  : 'cursor-not-allowed bg-surface-hover text-fg-muted'
              )}
            >
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </div>

        <textarea
          aria-label="记忆原文"
          value={draft}
          rows={8}
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full resize-y rounded-md border border-border bg-overlay px-2 py-1.5 font-mono text-meta leading-relaxed text-fg outline-none transition-colors focus:border-primary"
        />

        <p className="text-meta text-fg-muted">{view?.path}</p>

        {notice && (
          <p className={cn('text-meta', notice.kind === 'error' ? 'text-red-400' : 'text-fg-muted')}>
            {notice.text}
          </p>
        )}
      </section>
    </div>
  )
}

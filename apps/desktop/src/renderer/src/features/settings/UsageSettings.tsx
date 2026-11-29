import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Cpu, Download, Loader2 } from 'lucide-react'
import type { UsageExportFormat, UsageSummary } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { describeError } from '@renderer/lib/errors'
import { exactTokens, formatTokens } from '@renderer/lib/format'

/** 设置页「用量」tab：按天与按会话统计 token，并可导出对话记录 */
export function UsageSettings() {
  const [summary, setSummary] = useState<UsageSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** 「按天」只看最近几天 */
  const [range, setRange] = useState(30)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      setSummary(await window.api.usage.summary())
    } catch (error) {
      setFailed(true)
      setNotice(describeError(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function exportData(sessionId: string | null, format: UsageExportFormat): Promise<void> {
    const key = `${sessionId ?? 'all'}:${format}`
    setBusy(key)
    setNotice(null)

    try {
      const result = await window.api.usage.export({ sessionId, format })
      if (result === null) setNotice('已取消导出')
      else if (result.ok) setNotice(`已导出到 ${result.path}`)
      else setNotice(result.message ?? '导出失败')
    } finally {
      setBusy(null)
    }
  }

  if (!summary) {
    if (failed) {
      return (
        <div className="flex flex-col items-center gap-2 py-12 text-center text-body-sm text-fg-muted">
          <p className="break-all">统计失败：{notice}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md border border-border px-2 py-1 transition-colors hover:bg-surface-hover hover:text-fg"
          >
            重试
          </button>
        </div>
      )
    }

    return (
      <div className="flex items-center justify-center gap-2 py-12 text-body-sm text-fg-muted">
        <Loader2 size={14} className={cn(loading && 'animate-spin')} />
        正在统计…
      </div>
    )
  }

  const { totals } = summary
  const cacheRate =
    totals.promptTokens > 0 ? Math.round((totals.cachedTokens / totals.promptTokens) * 100) : 0
  const dayRows = summary.byDay.filter((bucket) => withinDays(bucket.key, range))

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatCard
          label="总 tokens"
          value={formatTokens(totals.totalTokens)}
          title={exactTokens(totals.totalTokens)}
        />
        <StatCard
          label="输入"
          value={formatTokens(totals.promptTokens)}
          title={exactTokens(totals.promptTokens)}
        />
        <StatCard
          label="输出"
          value={formatTokens(totals.completionTokens)}
          title={exactTokens(totals.completionTokens)}
        />
        <StatCard
          label="缓存命中"
          value={formatTokens(totals.cachedTokens)}
          title={exactTokens(totals.cachedTokens)}
        />
        <StatCard label="命中率" value={`${cacheRate}%`} />
        <StatCard label="消息" value={totals.messages} />
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-meta leading-relaxed text-fg-muted">
          共 {totals.sessions} 个会话，{totals.measuredTurns} 轮记录了用量。
          {totals.cacheWriteTokens > 0 &&
            `缓存写入 ${formatTokens(totals.cacheWriteTokens)} tokens。`}
          {totals.unreadableTurns > 0 && `（另有 ${totals.unreadableTurns} 条记录读不出来）`}
        </p>

        <div className="flex shrink-0 items-center gap-1">
          <ExportButton
            label="导出全部 Markdown"
            busy={busy === 'all:markdown'}
            onClick={() => void exportData(null, 'markdown')}
          />
          <ExportButton
            label="导出全部 JSON"
            busy={busy === 'all:json'}
            onClick={() => void exportData(null, 'json')}
          />
        </div>
      </div>

      {notice && <p className="break-all text-meta text-fg-muted">{notice}</p>}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-body-sm text-fg-muted">按天</p>
          <div className="flex items-center gap-1">
            {[7, 14, 30].map((days) => (
              <button
                key={days}
                type="button"
                aria-label={`最近 ${days} 天`}
                onClick={() => setRange(days)}
                className={cn(
                  'rounded-md border px-1.5 py-0.5 text-meta transition-colors',
                  range === days
                    ? 'border-primary text-fg'
                    : 'border-border text-fg-muted hover:text-fg'
                )}
              >
                {days} 天
              </button>
            ))}
          </div>
        </div>

        {dayRows.length === 0 ? (
          <p className="rounded bg-overlay px-2 py-3 text-meta text-fg-muted">这段时间没有记录。</p>
        ) : (
          <table className="w-full text-meta">
            <thead className="text-fg-muted">
              <tr className="border-b border-border">
                <th className="py-1 text-left font-normal">日期</th>
                <th className="py-1 text-right font-normal">消息</th>
                <th className="py-1 text-right font-normal">输入</th>
                <th className="py-1 text-right font-normal">输出</th>
                <th className="py-1 text-right font-normal">合计</th>
              </tr>
            </thead>
            <tbody>
              {dayRows.map((bucket) => (
                <tr key={bucket.key} className="border-b border-border/50 text-fg-muted">
                  <td className="py-1">{bucket.label}</td>
                  <td className="py-1 text-right">{bucket.messages}</td>
                  <td className="py-1 text-right" title={exactTokens(bucket.promptTokens)}>
                    {formatTokens(bucket.promptTokens)}
                  </td>
                  <td className="py-1 text-right" title={exactTokens(bucket.completionTokens)}>
                    {formatTokens(bucket.completionTokens)}
                  </td>
                  <td className="py-1 text-right text-fg" title={exactTokens(bucket.totalTokens)}>
                    {formatTokens(bucket.totalTokens)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="space-y-2">
        <p className="text-body-sm text-fg-muted">按模型</p>
        {summary.byModel.length === 0 ? (
          <p className="rounded bg-overlay px-2 py-3 text-meta text-fg-muted">还没有记录。</p>
        ) : (
          <ul className="space-y-1">
            {summary.byModel.map((bucket) => (
              <li
                key={bucket.key}
                className="flex items-center gap-2 rounded bg-overlay px-2 py-1.5 text-meta text-fg-muted"
              >
                <Cpu size={11} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={bucket.label}>
                  {bucket.label}
                </span>
                <span className="shrink-0">{bucket.messages} 条</span>
                <span className="shrink-0 text-fg" title={exactTokens(bucket.totalTokens)}>
                  {formatTokens(bucket.totalTokens)} tokens
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <p className="text-body-sm text-fg-muted">按会话</p>
        {summary.bySession.length === 0 ? (
          <p className="rounded bg-overlay px-2 py-3 text-meta text-fg-muted">还没有会话。</p>
        ) : (
          <ul className="space-y-1">
            {summary.bySession.map((bucket) => (
              <li
                key={bucket.key}
                className="flex items-center gap-2 rounded bg-overlay px-2 py-1.5 text-meta text-fg-muted"
              >
                <BarChart3 size={11} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={bucket.label}>
                  {bucket.label}
                </span>
                <span className="shrink-0">{bucket.messages} 条</span>
                <span className="shrink-0 text-fg" title={exactTokens(bucket.totalTokens)}>
                  {formatTokens(bucket.totalTokens)} tokens
                </span>
                <button
                  type="button"
                  aria-label={`导出会话 ${bucket.label}`}
                  title="导出这个会话"
                  disabled={busy !== null}
                  onClick={() => void exportData(bucket.key, 'markdown')}
                  className="shrink-0 text-fg-muted transition-colors hover:text-fg disabled:opacity-40"
                >
                  <Download size={11} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** 日期键（YYYY-MM-DD）是否落在最近 days 天里 */
function withinDays(key: string, days: number): boolean {
  const target = new Date(`${key}T00:00:00`).getTime()
  if (Number.isNaN(target)) return true
  return target >= Date.now() - days * 24 * 60 * 60 * 1000
}

function StatCard({ label, value, title }: { label: string; value: number | string; title?: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-2.5">
      <p className="text-meta text-fg-muted">{label}</p>
      <p className="mt-0.5 text-body" title={title}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
    </div>
  )
}

interface ExportButtonProps {
  label: string
  busy: boolean
  onClick: () => void
}

function ExportButton({ label, busy, onClick }: ExportButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={busy}
      onClick={onClick}
      className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
    >
      {busy ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
      {label.replace('导出', '')}
    </button>
  )
}

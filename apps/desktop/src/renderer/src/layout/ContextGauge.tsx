import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { ContextBreakdown } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { refreshContextUsage, useContextStore } from '@renderer/stores/context'
import { useLayoutStore } from '@renderer/stores/layout'

/** 环的尺寸：状态栏只有 28px 高，24px 是放得下的上限 */
const SIZE = 24
const STROKE = 3
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const BREAKDOWN_ROWS: { key: keyof ContextBreakdown; label: string }[] = [
  { key: 'base', label: '系统提示' },
  { key: 'project', label: '项目信息' },
  { key: 'summary', label: '摘要' },
  { key: 'memory', label: '记忆' },
  { key: 'skills', label: '技能' },
  { key: 'files', label: '引用文件' },
  { key: 'web', label: '联网内容' },
  { key: 'history', label: '历史消息' },
  { key: 'tools', label: '工具' }
]

/** 数字压缩一下：12.4k / 1.2M */
function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}

/** 占用越高越显眼 */
function toneOf(percent: number): string {
  if (percent >= 85) return 'text-red-400'
  if (percent >= 70) return 'text-amber-400'
  return 'text-primary'
}

function windowSourceLabel(source: 'config' | 'preset' | 'default'): string {
  if (source === 'config') return '手动设置'
  if (source === 'preset') return '按模型名推断'
  return '未知模型，用默认值'
}

/**
 * 状态栏里的上下文看板：环内是占用百分比，悬停或聚焦展开分项明细。
 * 环只有 22px，放不下百分号，所以环内只显示数字。
 */
export function ContextGauge() {
  const sessionId = useChatStore((state) => state.sessionId)
  const messages = useChatStore((state) => state.messages)
  const usage = useContextStore((state) => state.usage)
  const openSettings = useLayoutStore((state) => state.openSettings)

  const [compressing, setCompressing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  if (!sessionId || !usage) return null

  const used = usage.measuredTokens ?? usage.estimatedTokens
  const ratio = Math.min(1, Math.max(0, usage.percent / 100))
  const tone = toneOf(usage.percent)
  // 超过三位数就没法在环里排开了，用 99+ 顶着
  const ringLabel = usage.percent >= 100 ? '99+' : String(Math.round(usage.percent))

  const sessionTotal = messages.reduce((sum, message) => sum + (message.usage?.totalTokens ?? 0), 0)

  async function compact(): Promise<void> {
    if (!sessionId) return

    setCompressing(true)
    setNotice(null)
    try {
      const result = await window.api.compaction.run(sessionId)
      setNotice(
        result.compacted ? `已压缩 ${result.compressedCount} 条` : (result.reason ?? '这次没有需要压缩的内容')
      )
      refreshContextUsage(sessionId)
    } finally {
      setCompressing(false)
    }
  }

  return (
    <div className="group relative shrink-0">
      <div
        tabIndex={0}
        aria-label={`上下文占用 ${usage.percent}%`}
        className="flex cursor-default items-center gap-1.5 rounded-md px-1 py-0.5 outline-none transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover"
      >
        <span className="relative grid place-items-center" style={{ width: SIZE, height: SIZE }}>
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90">
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              className="stroke-border"
            />
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              stroke="currentColor"
              strokeDasharray={`${CIRCUMFERENCE * ratio} ${CIRCUMFERENCE}`}
              className={cn('transition-all duration-300', tone)}
            />
          </svg>
          <span className={cn('absolute text-[10px] leading-none tabular-nums', tone)}>
            {ringLabel}
          </span>
        </span>

        <span className="tabular-nums">
          {formatTokens(used)} / {formatTokens(usage.windowTokens)}
        </span>
      </div>

      {/* 看板贴在状态栏最右侧，面板必须向左展开，否则会被窗口右边裁掉 */}
      <div className="invisible absolute bottom-full right-0 z-40 mb-1 w-64 rounded-card border border-border bg-overlay p-2.5 text-[11px] opacity-0 shadow-2xl transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <p className="text-fg">上下文占用 {usage.percent}%</p>
        <p className="mt-0.5 text-fg-muted">
          {formatTokens(used)} / {formatTokens(usage.windowTokens)} tokens ·{' '}
          {usage.source === 'measured' ? '按上次请求实测' : '本地估算'}
        </p>
        <p className="text-fg-muted">窗口大小：{windowSourceLabel(usage.windowSource)}</p>
        <p className="text-fg-muted">
          自动压缩触发线 {formatTokens(usage.compaction.limitTokens)}
          {usage.compaction.enabled ? '' : '（已关闭自动压缩）'}
        </p>

        <div className="mt-2 space-y-0.5">
          {BREAKDOWN_ROWS.map((row) => {
            const value = usage.breakdown[row.key]
            return (
              <div key={row.key} className="flex items-center justify-between gap-2">
                <span className="text-fg-muted">{row.label}</span>
                <span className={cn('tabular-nums', value > 0 ? 'text-fg' : 'text-fg-muted/50')}>
                  {value > 0 ? formatTokens(value) : '—'}
                </span>
              </div>
            )
          })}
        </div>

        <p className="mt-2 text-fg-muted">本次会话累计 {formatTokens(sessionTotal)} tokens</p>

        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => void compact()}
            disabled={compressing}
            className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-50"
          >
            {compressing && <Loader2 size={10} className="animate-spin" />}
            立即压缩
          </button>
          <button
            type="button"
            onClick={() => openSettings('general')}
            className="rounded-md border border-border px-2 py-0.5 transition-colors hover:bg-surface-hover hover:text-fg"
          >
            压缩设置
          </button>
          <button
            type="button"
            onClick={() => openSettings('usage')}
            className="rounded-md border border-border px-2 py-0.5 transition-colors hover:bg-surface-hover hover:text-fg"
          >
            用量
          </button>
        </div>

        {notice && <p className="mt-1.5 text-fg-muted">{notice}</p>}
      </div>
    </div>
  )
}

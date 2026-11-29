import { useEffect, useRef, useState } from 'react'
import { Brain, ChevronRight, Loader2, Wrench } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useAppearanceStore } from '@renderer/stores/appearance'
import type { ToolCallStatus } from '@renderer/stores/chat'
import { ThinkingBody } from './ThinkingBlock'
import { ToolCallCard } from './ToolCallCard'
import { describeToolCall } from './toolArgs'

/** 一组工具调用的统一形状：生成中与历史消息都按它传进来 */
export interface ToolCallItem {
  key: string
  name: string
  args: string
  status: ToolCallStatus
  output: string
}

interface ToolCallGroupProps {
  calls: ToolCallItem[]
  /** 这一轮的思考内容；有就一起收进同一个「本轮过程」块 */
  reasoning?: string
  /**
   * 是否展开。
   * 生成中传 true —— 边跑边看到每一步在做什么；
   * 本轮结束、消息落库后传 false —— 收起成一行摘要，点开才看细节。
   */
  expanded: boolean
}

/** 思考内容按字数展示，一两千字写成 1.2k */
function reasoningLabel(text: string): string {
  if (text.length < 1000) return `${text.length} 字`
  return `${(text.length / 1000).toFixed(1)}k 字`
}

/** 动作归类：让摘要读起来是「修改 2 · 读取 3」，而不是只有个数 */
function bucketOf(name: string, args: string): string {
  const { action } = describeToolCall(name, args)

  if (action === '写入' || action === '编辑') return '修改'
  if (action === '读取' || action === '读取进程输出') return '读取'
  if (action === '查看目录') return '查看'
  if (action === '搜索' || action === '联网搜索' || action === '打开网页') return '检索'
  if (action === '执行' || action === '启动常驻进程' || action === '结束进程') return '执行'
  if (action === '写入进程输入') return '输入'
  if (action === '派发子任务') return '子任务'
  if (action === '调用外部工具') return '外部工具'
  if (action === '给出方案') return '方案'
  return '其它'
}

const BUCKET_ORDER = ['方案', '修改', '读取', '查看', '检索', '执行', '输入', '子任务', '外部工具', '其它']

/** 折叠态摘要：分类计数，失败与进行中都如实标出来 */
function summarize(calls: ToolCallItem[]): { text: string; failed: number; running: number } {
  const counts = new Map<string, number>()

  for (const call of calls) {
    const bucket = bucketOf(call.name, call.args)
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1)
  }

  const text = [...counts.entries()]
    .sort((left, right) => BUCKET_ORDER.indexOf(left[0]) - BUCKET_ORDER.indexOf(right[0]))
    .slice(0, 3)
    .map(([bucket, count]) => `${bucket} ${count}`)
    .join(' · ')

  return {
    text,
    failed: calls.filter((call) => call.status === 'error').length,
    running: calls.filter(
      (call) => call.status === 'running' || call.status === 'awaiting-permission'
    ).length
  }
}

/**
 * 正在跑的那一步：最后一个还没落定的调用。
 * 组展开时只把它打开，走完的上一步自动收起，屏幕不会越滚越长。
 */
function activeKeyOf(calls: ToolCallItem[]): string | null {
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const status = calls[index].status
    if (status === 'running' || status === 'awaiting-permission') return calls[index].key
  }
  return null
}

/**
 * 本轮过程：思考 + 工具操作合成一块。
 * 生成中展开、输出结束后收起——用户先看着它一步步做，结论出来后只留一行摘要。
 */
export function ToolCallGroup({ calls, reasoning = '', expanded }: ToolCallGroupProps) {
  const [open, setOpen] = useState(expanded)
  const previousExpanded = useRef(expanded)
  const showReasoning = useAppearanceStore((state) => state.showReasoning)
  const thinking = showReasoning ? reasoning.trim() : ''

  useEffect(() => {
    // 只在外部值真正翻转时同步一次（生成本轮结束就是这一次），其余时间尊重用户的手动开关
    if (previousExpanded.current === expanded) return
    previousExpanded.current = expanded
    setOpen(expanded)
  }, [expanded])

  if (calls.length === 0 && !thinking) return null

  const summary = summarize(calls)
  const activeKey = activeKeyOf(calls)

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface-raised/50">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? '收起本轮过程' : '展开本轮过程'}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
      >
        <ChevronRight
          size={12}
          className={cn('shrink-0 transition-transform', open && 'rotate-90')}
        />

        {thinking ? (
          <Brain size={12} className="shrink-0" />
        ) : (
          <Wrench size={12} className="shrink-0" />
        )}

        <span className="shrink-0">
          {calls.length > 0 ? `本轮过程 · ${calls.length} 项操作` : '思考过程'}
        </span>

        {!open && (
          <span className="min-w-0 truncate">
            {thinking && `· 思考 ${reasoningLabel(thinking)}`}
            {thinking && summary.text && ' · '}
            {summary.text}
          </span>
        )}

        <span className="ml-auto flex shrink-0 items-center gap-2">
          {summary.failed > 0 && <span className="text-red-400">{summary.failed} 项失败</span>}
          {summary.running > 0 && (
            <span className="flex items-center gap-1 text-amber-400">
              <Loader2 size={10} className="animate-spin" />
              {summary.running} 项进行中
            </span>
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-border">
          {thinking && <ThinkingBody text={thinking} />}
          {calls.length > 0 && (
            <div className={cn('space-y-1.5 px-2 py-2', thinking && 'border-t border-border/60')}>
              {calls.map((call) => (
                <ToolCallCard
                  key={call.key}
                  name={call.name}
                  args={call.args}
                  status={call.status}
                  output={call.output}
                  active={call.key === activeKey}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

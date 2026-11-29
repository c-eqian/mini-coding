import { useEffect, useMemo, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import type { ChoiceRequest, Message } from '@mini-coding/shared'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import type { ToolCallProgress, ToolCallStatus } from '@renderer/stores/chat'
import { LOCAL_MESSAGE_PREFIX } from '@renderer/stores/chat'
import { MessageItem, StreamingMessage, type ToolResultMap } from './MessageItem'
import { ChoicePrompt } from './ChoicePrompt'
import { ToolCallGroup, type ToolCallItem } from './ToolCallGroup'
import { TurnSummary } from './TurnSummary'
import { collectTurnChanges, isEmptyChanges, type TurnChanges } from './turnChanges'

interface MessageListProps {
  messages: Message[]
  draft: { content: string; reasoning: string; callIds: string[] } | null
  toolProgress: Record<string, ToolCallProgress>
  loading: boolean
  onStop: () => void
  onRewind: (messageId: string) => void
  onRestore: () => void
  /** 计划模式下等用户挑方案 */
  choice: ChoiceRequest | null
  onRespondChoice: (index: number | null) => void
  /** 方案卡上的「开始实施」；不传表示当前不该给这个入口 */
  onStartPlan?: (plan: string) => void
}

/** 渲染行：普通消息，或一组「只带工具调用」的助手消息 */
type Row =
  | { kind: 'message'; message: Message; hideReasoning?: boolean; changes?: TurnChanges }
  | { kind: 'ops'; key: string; messages: Message[]; extraReasoning?: string; changes?: TurnChanges }

/** 消息流：生成中固定在底部，容器在新内容到达时自动跟随 */
export function MessageList({
  messages,
  draft,
  toolProgress,
  loading,
  onStop,
  onRewind,
  onRestore,
  choice,
  onRespondChoice,
  onStartPlan
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null)
  const draftCalls = draft?.callIds.length ?? 0

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, draft?.content, draft?.reasoning, draftCalls])

  // 工具结果单独成行存放，渲染时按 callId 归到对应的调用卡片上
  const toolResults = useMemo<ToolResultMap>(() => {
    const map = new Map<string, Message>()
    for (const message of messages) {
      if (message.role === 'tool' && message.toolCallId) map.set(message.toolCallId, message)
    }
    return map
  }, [messages])

  // tool 角色的消息不单独成气泡；回退隐藏的消息只在末尾留一句提示
  const visible = useMemo(
    () => messages.filter((message) => message.role !== 'tool' && !message.hidden),
    [messages]
  )
  const hiddenCount = useMemo(
    () => messages.filter((message) => message.role !== 'tool' && message.hidden).length,
    [messages]
  )

  // 一次任务会拆成多条「只有工具调用」的助手消息，这里把连续的并成一组，
  // 免得界面上出现一串「1 项操作」。
  const rows = useMemo<Row[]>(() => {
    const list: Row[] = []
    let group: Message[] = []

    const flush = (): void => {
      if (group.length === 0) return
      list.push({ kind: 'ops', key: `ops-${group[0].id}`, messages: group })
      group = []
    }

    for (const message of visible) {
      const opsOnly =
        message.role === 'assistant' &&
        (message.toolCalls?.length ?? 0) > 0 &&
        message.content.trim().length === 0

      if (opsOnly) {
        group.push(message)
        continue
      }

      flush()
      list.push({ kind: 'message', message })
    }

    flush()

    // 最终的正文消息如果带思考，把它并进上一组「本轮过程」——同一轮的思考不该分成两块
    for (let index = 0; index < list.length; index += 1) {
      const row = list[index]
      const next = list[index + 1]
      if (row.kind !== 'ops' || !next || next.kind !== 'message') continue
      if (next.message.role !== 'assistant') continue

      const reasoning = next.message.reasoning?.trim()
      if (!reasoning) continue

      row.extraReasoning = reasoning
      next.hideReasoning = true
    }

    // 「本轮改动」按轮聚合：一条用户消息之后、下一条用户消息之前的调用都算同一轮。
    // 一轮里可能夹着好几段过程和多条正文，改动只挂在落点那一行上，避免同一份改动出现多次。
    let turnCalls: ToolCallItem[] = []
    let anchor: Row | null = null

    const flushTurn = (): void => {
      if (anchor && turnCalls.length > 0) {
        const changes = collectTurnChanges(turnCalls)
        if (!isEmptyChanges(changes)) anchor.changes = changes
      }
      turnCalls = []
      anchor = null
    }

    for (const row of list) {
      if (row.kind === 'message' && row.message.role === 'user') {
        flushTurn()
        continue
      }

      // 正文助手消息优先作为落点：改动显示在结论下方比显示在过程里更合理
      if (row.kind === 'message') {
        turnCalls.push(...callsOf([row.message], toolResults, toolProgress))
        anchor = row
        continue
      }

      turnCalls.push(...callsOf(row.messages, toolResults, toolProgress))
      if (!anchor) anchor = row
    }

    flushTurn()

    return list
  }, [visible, toolResults, toolProgress])

  // 只有「最近一条计划」才值得给「开始实施」入口：
  // planMode 是永久写进消息里的，不筛的话每张历史计划卡都会挂一个按钮
  const lastPlanId = useMemo(() => {
    for (let index = visible.length - 1; index >= 0; index -= 1) {
      const message = visible[index]
      if (message.role === 'assistant' && message.planMode && message.content) return message.id
    }
    return null
  }, [visible])

  // 只有「当前这一轮」的操作组跟随生成状态：生成中展开，结束后收起
  const streaming = draft !== null
  const lastOpsKey = rows.reduce<string | null>(
    (last, row) => (row.kind === 'ops' ? row.key : last),
    null
  )

  if (loading && visible.length === 0) {
    return <div className="min-h-0 flex-1" />
  }

  if (visible.length === 0 && !draft) {
    return (
      <div className="min-h-0 flex-1">
        <EmptyState
          icon={MessageSquare}
          title="开始新的对话"
          description="先在设置里配置模型。"
        />
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        {rows.map((row) =>
          row.kind === 'message' ? (
            <MessageItem
              key={row.message.id}
              message={row.message}
              toolResults={toolResults}
              toolProgress={toolProgress}
              hideReasoning={row.hideReasoning}
              changes={row.changes}
              onStartPlan={row.message.id === lastPlanId ? onStartPlan : undefined}
              // 还没落库的占位消息没有真实 id，回退无从下手
              onRewind={row.message.id.startsWith(LOCAL_MESSAGE_PREFIX) ? undefined : onRewind}
            />
          ) : (
            <OpsRow
              key={row.key}
              messages={row.messages}
              extraReasoning={row.extraReasoning}
              changes={row.changes}
              toolResults={toolResults}
              toolProgress={toolProgress}
              expanded={streaming && row.key === lastOpsKey}
            />
          )
        )}

        {draft && (
          <StreamingMessage
            content={draft.content}
            reasoning={draft.reasoning}
            calls={draft.callIds
              .map((callId) => toolProgress[callId])
              .filter((call): call is ToolCallProgress => call !== undefined)}
            onStop={onStop}
          />
        )}

        {choice && <ChoicePrompt request={choice} onRespond={onRespondChoice} />}

        {hiddenCount > 0 && (
          <div className="flex items-center justify-center gap-2 rounded-card border border-dashed border-border px-3 py-2 text-meta text-fg-muted">
            <span>从这里之后的 {hiddenCount} 条消息已回退</span>
            <button
              type="button"
              onClick={onRestore}
              className="rounded-md border border-border px-2 py-0.5 transition-colors hover:bg-surface-hover hover:text-fg"
            >
              恢复
            </button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  )
}

/** 把若干条「只有工具调用」的消息拍平成调用列表；实时进度优先于落库结果 */
function callsOf(
  messages: Message[],
  toolResults: ToolResultMap,
  toolProgress: Record<string, ToolCallProgress>
): ToolCallItem[] {
  const calls: ToolCallItem[] = []

  for (const message of messages) {
    for (const call of message.toolCalls ?? []) {
      const result = toolResults.get(call.id)
      calls.push({
        key: call.id,
        name: call.name,
        args: call.arguments,
        status:
          toolProgress[call.id]?.status ?? result?.toolStatus ?? ('running' as ToolCallStatus),
        output: toolProgress[call.id]?.output ?? result?.content ?? ''
      })
    }
  }

  return calls
}

/** 把若干条「只有工具调用」的消息合成一组操作；生成本轮展开，结束后收起 */
function OpsRow({
  messages,
  extraReasoning,
  changes,
  toolResults,
  toolProgress,
  expanded
}: {
  messages: Message[]
  extraReasoning?: string
  changes?: TurnChanges
  toolResults: ToolResultMap
  toolProgress: Record<string, ToolCallProgress>
  expanded: boolean
}) {
  const calls = callsOf(messages, toolResults, toolProgress)
  const reasoning: string[] = []

  for (const message of messages) {
    if (message.reasoning?.trim()) reasoning.push(message.reasoning.trim())
  }

  if (extraReasoning) reasoning.push(extraReasoning)

  return (
    <div>
      <ToolCallGroup expanded={expanded} calls={calls} reasoning={reasoning.join('\n\n')} />
      {changes && <TurnSummary changes={changes} />}
    </div>
  )
}

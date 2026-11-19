import { useEffect, useMemo, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import type { Message } from '@mini-coding/shared'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import type { ToolCallProgress } from '@renderer/stores/chat'
import { LOCAL_MESSAGE_PREFIX } from '@renderer/stores/chat'
import { MessageItem, StreamingMessage, type ToolResultMap } from './MessageItem'

interface MessageListProps {
  messages: Message[]
  draft: { content: string; reasoning: string; callIds: string[] } | null
  toolProgress: Record<string, ToolCallProgress>
  loading: boolean
  onStop: () => void
  onRewind: (messageId: string) => void
  onRestore: () => void
}

/** 消息流：生成中固定在底部，容器在新内容到达时自动跟随 */
export function MessageList({
  messages,
  draft,
  toolProgress,
  loading,
  onStop,
  onRewind,
  onRestore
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
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {visible.map((message) => (
          <MessageItem
            key={message.id}
            message={message}
            toolResults={toolResults}
            toolProgress={toolProgress}
            // 还没落库的占位消息没有真实 id，回退无从下手
            onRewind={message.id.startsWith(LOCAL_MESSAGE_PREFIX) ? undefined : onRewind}
          />
        ))}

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

        {hiddenCount > 0 && (
          <div className="flex items-center justify-center gap-2 rounded-card border border-dashed border-border px-3 py-2 text-[11px] text-fg-muted">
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

import { useState } from 'react'
import { AlertCircle, Eye, History, RotateCcw, Square, Undo2 } from 'lucide-react'
import type { Message, ToolStatus } from '@mini-coding/shared'
import { ConfirmDialog } from '@renderer/components/ui/ConfirmDialog'
import { CopyButton } from '@renderer/components/ui/CopyButton'
import { exactTokens, formatTokens } from '@renderer/lib/format'
import type { ToolCallProgress, ToolCallStatus } from '@renderer/stores/chat'
import { useChatStore } from '@renderer/stores/chat'
import { usePreviewStore } from '@renderer/stores/preview'
import { useProjectStore } from '@renderer/stores/project'
import { collectArtifacts } from './artifacts'
import { Markdown } from './Markdown'
import { PlanCard } from './PlanCard'
import { ThinkingBlock } from './ThinkingBlock'
import { ToolCallGroup } from './ToolCallGroup'

/** 工具调用 id -> 已落库的工具结果消息 */
export type ToolResultMap = Map<string, Message>

interface MessageItemProps {
  message: Message
  toolResults: ToolResultMap
  /** callId -> 实时进度，优先于落库状态 */
  toolProgress: Record<string, ToolCallProgress>
  /** 思考已经并进「本轮过程」块时，这里不再单独渲染 */
  hideReasoning?: boolean
  /** 从这条用户消息回退；不传则不显示回退入口 */
  onRewind?: (messageId: string) => void
  /** 方案卡上的「开始实施」；不传则不显示该按钮 */
  onStartPlan?: (plan: string) => void
}

/** 单条已落库的消息；tool 角色的消息会折叠进对应的工具卡片，不单独渲染 */
export function MessageItem({
  message,
  toolResults,
  toolProgress,
  hideReasoning = false,
  onRewind,
  onStartPlan
}: MessageItemProps) {
  const openPreview = usePreviewStore((state) => state.open)
  const checkpoints = useChatStore((state) => state.checkpoints)
  const rollbackCheckpoint = useChatStore((state) => state.rollbackCheckpoint)
  const [confirming, setConfirming] = useState(false)

  // 工具调用里的路径是相对工作目录的，预览时需要补全
  const workspaceRoot = useProjectStore(
    (state) => state.projects.find((item) => item.id === state.activeProjectId)?.path ?? null
  )

  // 这条用户消息那一回合留下的磁盘检查点；重试过多次时取最新的一条
  const checkpoint =
    message.role === 'user'
      ? (checkpoints.find((item) => item.messageId === message.id && !item.rolledBackAt) ?? null)
      : null

  if (message.role === 'user') {
    return (
      <div className="group flex items-center justify-end gap-1.5">
        {checkpoint && (
          <button
            type="button"
            aria-label="回退本回合的磁盘改动"
            title="回退本回合的磁盘改动"
            onClick={() => setConfirming(true)}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-fg-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-fg group-hover:opacity-100 focus:opacity-100"
          >
            <History size={12} />
          </button>
        )}

        {onRewind && (
          <button
            type="button"
            aria-label="从这条消息回退"
            title="从这条消息回退"
            onClick={() => onRewind(message.id)}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-fg-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-fg group-hover:opacity-100 focus:opacity-100"
          >
            <Undo2 size={12} />
          </button>
        )}

        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-card rounded-br-sm bg-primary px-3.5 py-2.5 text-sm text-primary-fg">
          {message.content}
        </div>

        {confirming && checkpoint && (
          <ConfirmDialog
            title="回退本回合的磁盘改动"
            description={`会用检查点里的内容覆盖 ${checkpoint.fileCount} 个文件，之后再手动改过的地方也会被覆盖${
              checkpoint.opaque.length > 0
                ? `。另有 ${checkpoint.opaque.length} 项无法自动还原：${checkpoint.opaque.join('；')}`
                : ''
            }`}
            confirmLabel="回退"
            destructive
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false)
              void rollbackCheckpoint(checkpoint.turnId)
            }}
          />
        )}
      </div>
    )
  }

  // 这条消息里写成功的、类型可预览的文件
  const artifacts = collectArtifacts(message.toolCalls, (callId) => {
    const status = toolProgress[callId]?.status ?? toolResults.get(callId)?.toolStatus
    return (status ?? null) as ToolStatus | null
  })

  return (
    <div className="group/message flex justify-start">
      <div className="max-w-[92%] min-w-0">
        {message.reasoning && !hideReasoning && <ThinkingBlock text={message.reasoning} />}

        {message.planMode && message.content ? (
          <PlanCard
            content={message.content}
            onStart={
              onStartPlan && !message.toolCalls ? () => onStartPlan(message.content) : undefined
            }
          />
        ) : (
          <div className="rounded-card rounded-bl-sm border border-border bg-surface-raised px-3.5 py-2.5">
            {message.content && <Markdown content={message.content} />}

          {message.toolCalls && message.toolCalls.length > 0 && (
            <div className="mt-2">
              <ToolCallGroup
                expanded={false}
                calls={message.toolCalls.map((call) => {
                  const result = toolResults.get(call.id)
                  return {
                    key: call.id,
                    name: call.name,
                    args: call.arguments,
                    status:
                      toolProgress[call.id]?.status ??
                      result?.toolStatus ??
                      ('running' as ToolCallStatus),
                    output: toolProgress[call.id]?.output ?? result?.content ?? ''
                  }
                })}
              />
            </div>
          )}

          {artifacts.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {artifacts.map((artifact) => (
                <button
                  key={artifact.path}
                  type="button"
                  onClick={() => openPreview(artifact.path, workspaceRoot)}
                  title={artifact.path}
                  className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                >
                  <Eye size={11} />
                  预览
                  <span className="max-w-[180px] truncate font-mono">{artifact.name}</span>
                </button>
              ))}
            </div>
          )}

          {message.usage && (
            <p
              className="mt-2 text-[11px] text-fg-muted"
              title={`精确值：本次 ${exactTokens(message.usage.totalTokens)}（输入 ${exactTokens(
                message.usage.promptTokens
              )} / 输出 ${exactTokens(message.usage.completionTokens)}）`}
            >
              本次消耗 {formatTokens(message.usage.totalTokens)} tokens（输入{' '}
              {formatTokens(message.usage.promptTokens)} / 输出{' '}
              {formatTokens(message.usage.completionTokens)}）
            </p>
          )}

          {message.content.trim().length > 0 && (
            <div className="mt-2 flex justify-end">
              <CopyButton
                label="复制回答"
                text={() => message.content}
                className="opacity-0 transition-opacity group-hover/message:opacity-100 focus:opacity-100"
              />
            </div>
          )}
          </div>
        )}
      </div>
    </div>
  )
}

interface StreamingMessageProps {
  content: string
  reasoning: string
  calls: ToolCallProgress[]
  onStop: () => void
}

/** 生成中的回答：思考块 + 正文 + 工具卡片 + 停止入口 */
export function StreamingMessage({ content, reasoning, calls, onStop }: StreamingMessageProps) {
  return (
    <div className="flex justify-start">
      <div className="min-w-0 max-w-[92%]">
        {(reasoning.length > 0 || calls.length > 0) && (
          <div className="mb-2">
            <ToolCallGroup
              expanded
              reasoning={reasoning}
              calls={calls.map((call) => ({
                key: call.callId,
                name: call.name,
                args: call.arguments,
                status: call.status,
                output: call.output
              }))}
            />
          </div>
        )}

        <div className="rounded-card rounded-bl-sm border border-border bg-surface-raised px-3.5 py-2.5">
          {content ? (
            <Markdown content={content} />
          ) : (
            <p className="text-sm text-fg-muted">正在生成…</p>
          )}

          <button
            type="button"
            onClick={onStop}
            className="mt-2 flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Square size={10} />
            停止生成
          </button>
        </div>
      </div>
    </div>
  )
}

interface ErrorBannerProps {
  message: string
  onRetry: () => void
  onDismiss: () => void
}

/** 生成失败时的提示与重试入口 */
export function ErrorBanner({ message, onRetry, onDismiss }: ErrorBannerProps) {
  return (
    <div className="flex items-start gap-2 rounded-card border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
      <AlertCircle size={14} className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1 break-all">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="flex shrink-0 items-center gap-1 rounded-md border border-red-500/30 px-2 py-0.5 transition-colors hover:bg-red-500/20"
      >
        <RotateCcw size={11} />
        重试
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 px-1 transition-colors hover:text-red-300"
      >
        关闭
      </button>
    </div>
  )
}

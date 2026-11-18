import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useChatStore } from '@renderer/stores/chat'
import { useProjectStore } from '@renderer/stores/project'

/**
 * 底部状态栏：只显示当前项目、会话、生成进度与 token 消耗。
 * 操作入口集中在对话区标题栏（见 layout/AppToolbar），这里保持纯信息条。
 */
export function StatusBar() {
  const projects = useProjectStore((state) => state.projects)
  const activeProjectId = useProjectStore((state) => state.activeProjectId)
  const sessionTitle = useChatStore((state) => state.sessionTitle)
  const messages = useChatStore((state) => state.messages)
  const draft = useChatStore((state) => state.draft)

  const [now, setNow] = useState(() => Date.now())

  // 生成期间每半秒刷新一次，让耗时肉眼可见地走
  useEffect(() => {
    if (!draft) return

    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [draft])

  const project = projects.find((item) => item.id === activeProjectId) ?? null

  // 汇总当前会话的 token 消耗，拆分口径放进 hover 提示
  const usage = messages.reduce(
    (total, message) => {
      if (!message.usage) return total
      total.prompt += message.usage.promptTokens
      total.completion += message.usage.completionTokens
      total.total += message.usage.totalTokens
      return total
    },
    { prompt: 0, completion: 0, total: 0 }
  )

  return (
    <footer className="flex h-7 shrink-0 items-center gap-2 border-t border-border bg-surface px-3 text-xs text-fg-muted">
      <span className="min-w-0 truncate" title={project?.path}>
        {project?.name ?? '未选择项目'}
      </span>
      <span className="text-border">·</span>
      <span className="min-w-0 truncate">{sessionTitle ?? '未选择会话'}</span>

      {draft && (
        <>
          <span className="text-border">·</span>
          <span className="flex shrink-0 items-center gap-1 text-primary">
            <Loader2 size={11} className="animate-spin" />
            正在生成 {Math.max(0, Math.round((now - draft.startedAt) / 1000))}s
          </span>
        </>
      )}

      {usage.total > 0 && (
        <>
          <span className="text-border">·</span>
          <span
            className="shrink-0"
            title={`输入 ${usage.prompt} tokens / 输出 ${usage.completion} tokens`}
          >
            已用 {usage.total} tokens
          </span>
        </>
      )}
    </footer>
  )
}

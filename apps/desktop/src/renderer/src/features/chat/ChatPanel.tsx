import { useEffect } from 'react'
import { Info, X } from 'lucide-react'
import { AppToolbar } from '@renderer/layout/AppToolbar'
import { PanelHeader } from '@renderer/components/ui/PanelHeader'
import { useChatStore } from '@renderer/stores/chat'
import { useModelConfigStore } from '@renderer/stores/modelConfig'
import { usePluginStore } from '@renderer/stores/plugin'
import { useProjectStore } from '@renderer/stores/project'
import { useSkillStore } from '@renderer/stores/skill'
import { Composer } from './Composer'
import { ErrorBanner } from './MessageItem'
import { MessageList } from './MessageList'
import { ModelSwitcher } from './ModelSwitcher'
import { PermissionPrompt } from './PermissionPrompt'

/**
 * 发起一轮生成：还没有会话时先建一个，标题取首条消息。
 * 输入框与迷你弹窗共用这一条路径。
 */
async function sendPrompt(prompt: string, skillIds: string[]): Promise<void> {
  if (!useChatStore.getState().sessionId) await useProjectStore.getState().startSession(prompt)
  await useChatStore.getState().send(prompt, skillIds)
  useSkillStore.getState().clearSelected()
}

/** 中间栏：对话区域 */
export function ChatPanel() {
  const messages = useChatStore((state) => state.messages)
  const draft = useChatStore((state) => state.draft)
  const toolProgress = useChatStore((state) => state.toolProgress)
  const permission = useChatStore((state) => state.permission)
  const choice = useChatStore((state) => state.choice)
  const respondChoice = useChatStore((state) => state.respondChoice)
  const setPermissionMode = useChatStore((state) => state.setPermissionMode)
  const permissionMode = useChatStore((state) => state.permissionMode)
  const loading = useChatStore((state) => state.loading)
  const modelConfigId = useChatStore((state) => state.modelConfigId)
  const initChat = useChatStore((state) => state.init)
  const stop = useChatStore((state) => state.stop)
  const retry = useChatStore((state) => state.retry)
  const respondPermission = useChatStore((state) => state.respondPermission)
  const rewind = useChatStore((state) => state.rewind)
  const restore = useChatStore((state) => state.restore)
  const dismissError = useChatStore((state) => state.dismissError)
  const notice = useChatStore((state) => state.notice)
  const dismissNotice = useChatStore((state) => state.dismissNotice)

  const initProjects = useProjectStore((state) => state.init)
  // 项目技能跟着项目走，切换项目要重新扫描
  const activeProjectPath = useProjectStore(
    (state) => state.projects.find((item) => item.id === state.activeProjectId)?.path ?? null
  )

  const configs = useModelConfigStore((state) => state.configs)
  const loadConfigs = useModelConfigStore((state) => state.load)
  const loadSkills = useSkillStore((state) => state.load)
  const loadPlugins = usePluginStore((state) => state.load)

  useEffect(() => {
    void loadConfigs()
    void initChat()
    void initProjects()
    void loadPlugins()
  }, [initChat, initProjects, loadConfigs, loadPlugins])

  useEffect(() => {
    void loadSkills(activeProjectPath)
  }, [loadSkills, activeProjectPath])

  const hasModel = modelConfigId !== null || configs.length > 0
  const streaming = draft !== null && draft.error === null

  // 迷你输入框提交的内容也走这条路径
  useEffect(() => {
    return window.api.quick.onPrompt(({ prompt }) => {
      void sendPrompt(prompt, [])
    })
  }, [])

  return (
    <div className="flex h-full flex-col bg-surface">
      <PanelHeader title="对话">
        <div className="flex min-w-0 items-center gap-1.5">
          <ModelSwitcher />
          <AppToolbar />
        </div>
      </PanelHeader>

      <MessageList
        messages={messages}
        draft={streaming ? draft : null}
        toolProgress={toolProgress}
        loading={loading}
        onStop={() => void stop()}
        onRewind={(messageId) => void rewind(messageId)}
        onRestore={() => void restore()}
        choice={choice}
        onRespondChoice={(index) => void respondChoice(index)}
        onStartPlan={
          // 只有还停在计划模式时才给入口：已经切走（或早就实施过）的会话，
          // 历史计划卡不该再显示「开始实施」
          permissionMode === 'plan'
            ? (plan) => {
                // 从「看方案」过渡到「动手改」：先切回请求审批，再把这份方案交给模型执行
                void setPermissionMode('ask')
                void sendPrompt(`按下面的方案开始实施：\n\n${plan}`, [])
              }
            : undefined
        }
      />

      <div className="shrink-0 space-y-2 px-4 pb-2">
        {draft?.error && (
          <div className="mx-auto max-w-4xl">
            <ErrorBanner
              message={draft.error}
              onRetry={() => void retry()}
              onDismiss={dismissError}
            />
          </div>
        )}

        {notice && (
          <div className="mx-auto flex max-w-4xl items-start gap-2 rounded-card border border-border bg-surface-raised px-3 py-2 text-body-sm text-fg-muted">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1">{notice}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={dismissNotice}
              className="shrink-0 px-1 transition-colors hover:text-fg"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {permission && (
          <div className="mx-auto max-w-4xl">
            <PermissionPrompt
              request={permission}
              onRespond={(decision, options) => void respondPermission(decision, options)}
            />
          </div>
        )}
      </div>

      <Composer
        disabled={!hasModel}
        streaming={streaming}
        placeholder={hasModel ? '输入问题，Enter 发送，Shift + Enter 换行' : '请先在设置里配置模型'}
        onSend={(prompt, skillIds) => void sendPrompt(prompt, skillIds)}
        onStop={() => void stop()}
      />
    </div>
  )
}

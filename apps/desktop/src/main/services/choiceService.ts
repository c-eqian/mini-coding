import { randomUUID } from 'node:crypto'
import type { ChoiceRequest } from '@mini-coding/shared'
import type { ChoiceOutcome, ChoicePrompt } from '@mini-coding/agent-core'

interface PendingChoice {
  runId: string
  sessionId: string
  options: ChoicePrompt['options']
  resolve: (outcome: ChoiceOutcome) => void
}

const pending = new Map<string, PendingChoice>()

export interface ChoiceGate {
  request: (input: {
    runId: string
    sessionId: string
    prompt: ChoicePrompt
  }) => Promise<ChoiceOutcome>
}

/**
 * 计划模式下请用户挑方案。
 * 和权限闸门一样会一直阻塞，直到界面上做出选择或本轮被中断。
 */
export function createChoiceGate(notify: (request: ChoiceRequest) => void): ChoiceGate {
  return {
    async request(input) {
      const requestId = randomUUID()

      return new Promise<ChoiceOutcome>((resolve) => {
        pending.set(requestId, {
          runId: input.runId,
          sessionId: input.sessionId,
          options: input.prompt.options,
          resolve
        })

        notify({
          requestId,
          runId: input.runId,
          sessionId: input.sessionId,
          question: input.prompt.question,
          research: input.prompt.research ?? null,
          options: input.prompt.options,
          recommendedIndex: input.prompt.recommendedIndex ?? null,
          recommendReason: input.prompt.recommendReason ?? null
        })
      })
    }
  }
}

/** 处理渲染进程回传的选择 */
export function resolveChoice(input: { requestId: string; index: number | null }): void {
  const entry = pending.get(input.requestId)
  if (!entry) return

  pending.delete(input.requestId)

  if (input.index === null || !entry.options[input.index]) {
    entry.resolve({
      index: null,
      note: '用户没有选择任何方案。请直接给出你认为最合适的一条，并说明理由；不要重复提问。'
    })
    return
  }

  const chosen = entry.options[input.index]
  entry.resolve({
    index: input.index,
    note: `用户选择了第 ${input.index + 1} 个方案「${chosen.title}」。请按这条方案输出详细实施步骤（改哪些文件、分几步、风险与回退），不要直接动手改代码。`
  })
}

/** 本轮被中断：让等待中的选择立即返回，避免卡住 */
export function cancelChoicesForRun(runId: string): void {
  for (const [requestId, entry] of pending) {
    if (entry.runId !== runId) continue

    pending.delete(requestId)
    entry.resolve({ index: null, note: '本轮已中断，用户的选择没有完成。' })
  }
}

/** 切换会话权限模式等场景：取消该会话所有待选，模型据此收尾 */
export function cancelChoicesForSession(sessionId: string): void {
  for (const [requestId, entry] of pending) {
    if (entry.sessionId !== sessionId) continue

    pending.delete(requestId)
    entry.resolve({ index: null, note: '当前不再是计划模式，请直接给出结论，不要再等待用户选择。' })
  }
}

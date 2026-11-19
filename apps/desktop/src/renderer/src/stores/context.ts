import { create } from 'zustand'
import type { ContextUsage } from '@mini-coding/shared'
import { describeError } from '@renderer/lib/errors'
import { useSkillStore } from '@renderer/stores/skill'

interface ContextState {
  /** 当前会话的上下文占用；没有会话时为 null */
  usage: ContextUsage | null
  loading: boolean
  error: string | null
  /** 拉取指定会话的占用情况；技能正文会进系统提示，所以要带上本轮选中的技能 */
  load: (sessionId: string | null, skillIds?: string[]) => Promise<void>
  clear: () => void
}

/** 上下文用量：由状态栏展示，运行结束与切换会话时刷新 */
export const useContextStore = create<ContextState>((set) => ({
  usage: null,
  loading: false,
  error: null,

  async load(sessionId, skillIds = []) {
    if (!sessionId) {
      set({ usage: null, error: null })
      return
    }

    set({ loading: true })
    try {
      set({ usage: await window.api.context.usage(sessionId, skillIds), error: null })
    } catch (error) {
      set({ error: describeError(error) })
    } finally {
      set({ loading: false })
    }
  },

  clear: () => set({ usage: null, error: null })
}))

/**
 * 按当前会话与已选技能刷新一次。
 * 技能正文会进系统提示，所以调用方不必自己关心技能从哪来。
 */
export function refreshContextUsage(sessionId: string | null): void {
  void useContextStore.getState().load(sessionId, useSkillStore.getState().selected)
}

import { create } from 'zustand'
import type { CompactionSettings, CompactionState } from '@mini-coding/shared'

export interface CompactionNotice {
  kind: 'ok' | 'error'
  text: string
}

interface CompactionStoreState {
  sessionId: string | null
  state: CompactionState | null
  loading: boolean
  busy: boolean
  notice: CompactionNotice | null
  load: (sessionId: string | null, skillIds?: string[]) => Promise<void>
  save: (settings: CompactionSettings) => Promise<void>
  /** 手动压缩当前会话，忽略阈值 */
  run: () => Promise<void>
  setNotice: (notice: CompactionNotice | null) => void
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 上下文压缩的设置与当前状态；没有会话时只显示设置 */
export const useCompactionStore = create<CompactionStoreState>((set, get) => ({
  sessionId: null,
  state: null,
  loading: false,
  busy: false,
  notice: null,

  async load(sessionId, skillIds = []) {
    set({ sessionId, loading: true })
    try {
      set({ state: await window.api.compaction.get(sessionId, skillIds) })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ loading: false })
    }
  },

  async save(settings) {
    set({ busy: true })
    try {
      const saved = await window.api.compaction.save(settings)
      const state = get().state
      set({ state: state ? { ...state, settings: saved } : null })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  async run() {
    const sessionId = get().sessionId
    if (!sessionId) {
      set({ notice: { kind: 'error', text: '先开始一个会话再压缩' } })
      return
    }

    set({ busy: true })
    try {
      const result = await window.api.compaction.run(sessionId)
      set({
        state: result.state,
        notice: result.compacted
          ? { kind: 'ok', text: `已把 ${result.compressedCount} 条消息压成摘要` }
          : { kind: 'error', text: result.reason ?? '这次没有需要压缩的内容' }
      })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  setNotice: (notice) => set({ notice })
}))

import { create } from 'zustand'
import { renderMemoryContent, type MemoryView } from '@mini-coding/shared'

export interface MemoryNotice {
  kind: 'ok' | 'error'
  text: string
}

interface MemoryStoreState {
  projectPath: string | null
  view: MemoryView | null
  /** 编辑中的原文，保存后才写回文件 */
  draft: string
  loading: boolean
  busy: boolean
  notice: MemoryNotice | null
  load: (projectPath: string | null) => Promise<void>
  setDraft: (value: string) => void
  save: () => Promise<void>
  setEnabled: (enabled: boolean) => Promise<void>
  /** 删掉一条，其余保持原样写回 */
  removeEntry: (entry: string) => Promise<void>
  /** 追加一条；已经有同样的条目就不再重复添加，返回是否真的加上了 */
  addEntry: (entry: string) => Promise<boolean>
  clear: () => Promise<void>
  reveal: () => Promise<void>
  setNotice: (notice: MemoryNotice | null) => void
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 项目记忆：按项目读写 .mini-coding/memory.md */
export const useMemoryStore = create<MemoryStoreState>((set, get) => ({
  projectPath: null,
  view: null,
  draft: '',
  loading: false,
  busy: false,
  notice: null,

  async load(projectPath) {
    if (!projectPath) {
      set({ projectPath: null, view: null, draft: '', notice: null })
      return
    }

    set({ projectPath, loading: true })
    try {
      const view = await window.api.memory.get(projectPath)
      set({ view, draft: view.content })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ loading: false })
    }
  },

  setDraft: (value) => set({ draft: value }),

  async save() {
    const projectPath = get().projectPath
    if (!projectPath) return

    set({ busy: true })
    try {
      const view = await window.api.memory.save({ projectPath, content: get().draft })
      set({ view, draft: view.content, notice: { kind: 'ok', text: '已保存' } })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  async setEnabled(enabled) {
    const projectPath = get().projectPath

    set({ busy: true })
    try {
      const view = await window.api.memory.setEnabled({ enabled, projectPath })
      set({ view, draft: view.content })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  async removeEntry(entry) {
    const projectPath = get().projectPath
    const view = get().view
    if (!projectPath || !view) return

    const content = renderMemoryContent(view.entries.filter((item) => item !== entry))

    set({ busy: true })
    try {
      const next = await window.api.memory.save({ projectPath, content })
      set({ view: next, draft: next.content, notice: { kind: 'ok', text: '已删除' } })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  async addEntry(entry) {
    const projectPath = get().projectPath
    const view = get().view
    if (!projectPath || !view) return false

    const text = entry.trim()
    if (!text) return false

    const exists = view.entries.some((item) => item.trim().toLowerCase() === text.toLowerCase())
    if (exists) {
      set({ notice: { kind: 'error', text: '已经有同样的条目' } })
      return false
    }

    const content = renderMemoryContent([...view.entries, text])

    set({ busy: true })
    try {
      const next = await window.api.memory.save({ projectPath, content })
      set({ view: next, draft: next.content, notice: { kind: 'ok', text: '已添加' } })
      return true
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
      return false
    } finally {
      set({ busy: false })
    }
  },

  async clear() {
    const projectPath = get().projectPath
    if (!projectPath) return

    set({ busy: true })
    try {
      const next = await window.api.memory.save({
        projectPath,
        content: renderMemoryContent([])
      })
      set({ view: next, draft: next.content, notice: { kind: 'ok', text: '已清空' } })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: false })
    }
  },

  async reveal() {
    const projectPath = get().projectPath
    if (projectPath) await window.api.memory.reveal(projectPath)
  },

  setNotice: (notice) => set({ notice })
}))

import { create } from 'zustand'
import type { GitDiff, GitRepositoryState, GitSyncAction } from '@mini-coding/shared'

export interface GitNotice {
  kind: 'ok' | 'error'
  text: string
}

export interface GitSelection {
  path: string
  /** true 表示看已暂存的那一份 */
  staged: boolean
}

interface GitState {
  projectPath: string | null
  state: GitRepositoryState | null
  loading: boolean
  /** 正在进行的写操作，用于禁用按钮 */
  busy: string | null
  selection: GitSelection | null
  diff: GitDiff | null
  diffLoading: boolean
  notice: GitNotice | null

  refresh: (projectPath: string | null) => Promise<void>
  select: (selection: GitSelection | null) => Promise<void>
  stage: (paths: string[]) => Promise<void>
  unstage: (paths: string[]) => Promise<void>
  commit: (message: string) => Promise<boolean>
  discard: (paths: string[]) => Promise<void>
  sync: (action: GitSyncAction) => Promise<void>
  setNotice: (notice: GitNotice | null) => void
}

type Setter = (patch: Partial<GitState>) => void
type Getter = () => GitState

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function selectionExists(state: GitRepositoryState, selection: GitSelection): boolean {
  const list = selection.staged ? state.staged : state.unstaged
  return list.some((file) => file.path === selection.path)
}

/** 改动之后重新取一遍当前文件的差异；文件已经不在列表里就清掉选中态 */
async function syncSelection(get: Getter, set: Setter): Promise<void> {
  const { state, projectPath, selection } = get()

  if (!state?.isRepo || !projectPath || !selection || !selectionExists(state, selection)) {
    set({ selection: null, diff: null })
    return
  }

  set({ diffLoading: true })
  try {
    const diff = await window.api.git.diff({
      projectPath,
      path: selection.path,
      staged: selection.staged
    })
    set({ diff })
  } catch (error) {
    set({ diff: null, notice: { kind: 'error', text: describeError(error) } })
  } finally {
    set({ diffLoading: false })
  }
}

/**
 * Git 面板状态。
 * 写操作都返回最新的仓库状态，因此不需要额外再拉一次。
 */
export const useGitStore = create<GitState>((set, get) => ({
  projectPath: null,
  state: null,
  loading: false,
  busy: null,
  selection: null,
  diff: null,
  diffLoading: false,
  notice: null,

  async refresh(projectPath) {
    if (!projectPath) {
      set({ projectPath: null, state: null, selection: null, diff: null, notice: null })
      return
    }

    set({ loading: true, projectPath })
    try {
      const state = await window.api.git.status(projectPath)
      set({ state })
      await syncSelection(get, set)
    } catch (error) {
      set({ state: null, notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ loading: false })
    }
  },

  async select(selection) {
    set({ selection, diff: null })
    if (!selection) return
    await syncSelection(get, set)
  },

  async stage(paths) {
    const projectPath = get().projectPath
    if (!projectPath || paths.length === 0) return

    set({ busy: 'stage' })
    try {
      set({ state: await window.api.git.stage(projectPath, paths) })
      await syncSelection(get, set)
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: null })
    }
  },

  async unstage(paths) {
    const projectPath = get().projectPath
    if (!projectPath || paths.length === 0) return

    set({ busy: 'unstage' })
    try {
      set({ state: await window.api.git.unstage(projectPath, paths) })
      await syncSelection(get, set)
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: null })
    }
  },

  async discard(paths) {
    const projectPath = get().projectPath
    if (!projectPath || paths.length === 0) return

    set({ busy: 'discard' })
    try {
      set({ state: await window.api.git.discard(projectPath, paths) })
      set({ notice: { kind: 'ok', text: `已丢弃 ${paths.length} 个文件的改动` } })
      await syncSelection(get, set)
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: null })
    }
  },

  async commit(message) {
    const projectPath = get().projectPath
    if (!projectPath) return false

    set({ busy: 'commit' })
    try {
      const result = await window.api.git.commit(projectPath, message)
      set({ state: result.state, notice: { kind: result.ok ? 'ok' : 'error', text: result.message } })
      await syncSelection(get, set)
      return result.ok
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
      return false
    } finally {
      set({ busy: null })
    }
  },

  async sync(action) {
    const projectPath = get().projectPath
    if (!projectPath) return

    set({ busy: action })
    try {
      const result = await window.api.git.sync(projectPath, action)
      set({ notice: { kind: result.ok ? 'ok' : 'error', text: result.message } })
    } catch (error) {
      set({ notice: { kind: 'error', text: describeError(error) } })
    } finally {
      set({ busy: null })
      await get().refresh(projectPath)
    }
  },

  setNotice: (notice) => set({ notice })
}))

import { create } from 'zustand'
import type { Project, Session } from '@mini-coding/shared'
import { toSessionTitle } from '@renderer/lib/text'
import { useChatStore } from './chat'

interface ProjectState {
  projects: Project[]
  /** 全部会话，侧栏分组与切换都从这里派生 */
  sessions: Session[]
  activeProjectId: string | null
  expandedProjectIds: string[]
  loading: boolean
  init: () => Promise<void>
  refresh: () => Promise<void>
  selectProject: (projectId: string) => Promise<void>
  toggleExpanded: (projectId: string) => void
  createProject: () => Promise<void>
  removeProject: (projectId: string) => Promise<void>
  startSession: (titleHint?: string) => Promise<void>
  openSession: (session: Session) => Promise<void>
  renameSession: (sessionId: string, title: string) => Promise<void>
  removeSession: (sessionId: string, projectId: string | null) => Promise<void>
}

/** 取某个项目下的会话；projectId 传 null 表示未归档 */
function sessionsOf(all: Session[], projectId: string | null): Session[] {
  return all.filter((session) => session.projectId === projectId)
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  sessions: [],
  activeProjectId: null,
  expandedProjectIds: [],
  loading: false,

  async init() {
    set({ loading: true })
    try {
      const projects = await window.api.project.list()
      const sessions = await window.api.session.list({})
      set({ projects, sessions })

      const first = projects[0]
      if (first) {
        await get().selectProject(first.id)
        return
      }

      // 一个项目都没有时，接着最近一条未归档会话
      set({ activeProjectId: null })
      await useChatStore.getState().openSession(sessions[0] ?? null)
    } finally {
      set({ loading: false })
    }
  },

  async refresh() {
    const projects = await window.api.project.list()
    const sessions = await window.api.session.list({})
    set({ projects, sessions })
  },

  async selectProject(projectId) {
    set((state) => ({
      activeProjectId: projectId,
      // 选中的项目默认展开
      expandedProjectIds: state.expandedProjectIds.includes(projectId)
        ? state.expandedProjectIds
        : [...state.expandedProjectIds, projectId]
    }))

    const pool = sessionsOf(get().sessions, projectId)
    await useChatStore.getState().openSession(pool[0] ?? null)
  },

  toggleExpanded(projectId) {
    set((state) => ({
      expandedProjectIds: state.expandedProjectIds.includes(projectId)
        ? state.expandedProjectIds.filter((id) => id !== projectId)
        : [...state.expandedProjectIds, projectId]
    }))
  },

  async createProject() {
    const picked = await window.api.project.pick()
    if (!picked) return

    const project = await window.api.project.create({ name: picked.name, path: picked.path })
    await get().refresh()
    await get().selectProject(project.id)
  },

  async removeProject(projectId) {
    const wasActive = get().activeProjectId === projectId
    await window.api.project.remove(projectId)
    await get().refresh()

    if (!wasActive) return

    const next = get().projects[0]
    if (next) {
      await get().selectProject(next.id)
      return
    }

    set({ activeProjectId: null })
    await useChatStore.getState().openSession(sessionsOf(get().sessions, null)[0] ?? null)
  },

  async startSession(titleHint) {
    const session = await window.api.session.create({
      projectId: get().activeProjectId,
      modelConfigId: useChatStore.getState().modelConfigId,
      model: useChatStore.getState().model,
      // 建会话时带上当前的权限模式，切换过模式后新会话不会再退回默认值
      permissionMode: useChatStore.getState().permissionMode,
      title: titleHint ? toSessionTitle(titleHint) : '新会话'
    })

    await get().refresh()
    await useChatStore.getState().openSession(session)
  },

  async openSession(session) {
    await useChatStore.getState().openSession(session)
  },

  async renameSession(sessionId, title) {
    await window.api.session.rename(sessionId, title)
    await get().refresh()

    if (useChatStore.getState().sessionId === sessionId) {
      useChatStore.getState().setSessionTitle(title)
    }
  },

  async removeSession(sessionId, projectId) {
    const wasActive = useChatStore.getState().sessionId === sessionId
    await window.api.session.remove(sessionId)
    await get().refresh()

    if (!wasActive) return

    await useChatStore
      .getState()
      .openSession(sessionsOf(get().sessions, projectId)[0] ?? null)
  }
}))

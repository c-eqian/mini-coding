import { create } from 'zustand'

interface LayoutState {
  /** 左侧项目 / 会话栏是否可见 */
  sidebarVisible: boolean
  /** 设置弹窗是否展开 */
  settingsVisible: boolean
  /** 右侧改动面板是否展开；展开时临时占用预览的位置 */
  changesVisible: boolean
  toggleSidebar: () => void
  toggleSettings: () => void
  toggleChanges: () => void
}

/** 界面布局状态：面板开合。主题相关的状态在 stores/appearance 里 */
export const useLayoutStore = create<LayoutState>((set) => ({
  sidebarVisible: true,
  settingsVisible: false,
  changesVisible: false,
  toggleSidebar: () => set((state) => ({ sidebarVisible: !state.sidebarVisible })),
  toggleSettings: () => set((state) => ({ settingsVisible: !state.settingsVisible })),
  toggleChanges: () => set((state) => ({ changesVisible: !state.changesVisible }))
}))

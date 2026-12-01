import { create } from 'zustand'

/** 设置面板的分区标识，与 SettingsPanel 里的 tab 列表保持一致 */
export type SettingsTabId =
  | 'general'
  | 'appearance'
  | 'models'
  | 'plugins'
  | 'skills'
  | 'memory'
  | 'usage'
  | 'about'

interface LayoutState {
  /** 左侧项目 / 会话栏是否可见 */
  sidebarVisible: boolean
  /** 设置弹窗是否展开 */
  settingsVisible: boolean
  /** 右侧改动面板是否展开；展开时临时占用预览的位置 */
  changesVisible: boolean
  /** 打开设置时要定位到的分区；为空表示回到默认分区 */
  settingsTab: SettingsTabId | null
  toggleSidebar: () => void
  toggleSettings: () => void
  toggleChanges: () => void
  /** 直接设置改动面板的显隐；打开其它右栏内容时用它让位 */
  setChangesVisible: (visible: boolean) => void
  /** 打开设置并定位到指定分区 */
  openSettings: (tab?: SettingsTabId) => void
}

/** 界面布局状态：面板开合。主题相关的状态在 stores/appearance 里 */
export const useLayoutStore = create<LayoutState>((set) => ({
  sidebarVisible: true,
  settingsVisible: false,
  changesVisible: false,
  settingsTab: null,
  toggleSidebar: () => set((state) => ({ sidebarVisible: !state.sidebarVisible })),
  // 普通开合不指定分区，避免上次跳转的目标一直留着
  toggleSettings: () =>
    set((state) => ({ settingsVisible: !state.settingsVisible, settingsTab: null })),
  toggleChanges: () => set((state) => ({ changesVisible: !state.changesVisible })),
  setChangesVisible: (visible) => set({ changesVisible: visible }),
  openSettings: (tab) => set({ settingsVisible: true, settingsTab: tab ?? null })
}))

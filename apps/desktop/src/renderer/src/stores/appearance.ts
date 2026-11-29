import { create } from 'zustand'
import {
  DEFAULT_BACKGROUND,
  DEFAULT_THEME_ID,
  type BackgroundSettings,
  type FontSize,
  type ThemeView
} from '@mini-coding/shared'

interface AppearanceState {
  loaded: boolean
  themes: ThemeView[]
  themeId: string
  background: BackgroundSettings
  /** 背景图的数据地址，未启用时为 null */
  backgroundDataUrl: string | null
  /** 对话里是否显示模型的思考过程 */
  showReasoning: boolean
  /** 界面字号档位 */
  fontSize: FontSize
  /** 上一次操作的失败原因，例如主题包不合法、图片过大 */
  message: string | null
  load: () => Promise<void>
  setTheme: (id: string) => Promise<void>
  updateBackground: (patch: Partial<BackgroundSettings>) => Promise<void>
  setShowReasoning: (show: boolean) => Promise<void>
  setFontSize: (size: FontSize) => Promise<void>
  pickBackground: () => Promise<void>
  clearBackground: () => Promise<void>
  importTheme: () => Promise<void>
  removeTheme: (id: string) => Promise<void>
  dismissMessage: () => void
}

/**
 * 外观状态：主题列表与当前选择，读写都经过主进程落库。
 * 落库是整份覆盖，所以每处 save 都必须带上全部字段，否则会把没动的项重置。
 */
export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  loaded: false,
  themes: [],
  themeId: DEFAULT_THEME_ID,
  background: { ...DEFAULT_BACKGROUND },
  backgroundDataUrl: null,
  showReasoning: false,
  fontSize: 'default',
  message: null,

  async load() {
    const [themes, appearance] = await Promise.all([
      window.api.theme.list(),
      window.api.appearance.get()
    ])

    set({
      themes,
      themeId: appearance.themeId,
      background: appearance.background,
      backgroundDataUrl: appearance.backgroundDataUrl,
      showReasoning: appearance.showReasoning,
      fontSize: appearance.fontSize,
      loaded: true
    })
  },

  async setTheme(themeId) {
    // 先切再存，界面不必等落库
    set({ themeId })
    const saved = await window.api.appearance.save({
      themeId,
      background: get().background,
      showReasoning: get().showReasoning,
      fontSize: get().fontSize
    })
    set({ themeId: saved.themeId })
  },

  async updateBackground(patch) {
    const background = { ...get().background, ...patch }
    set({ background })
    const saved = await window.api.appearance.save({
      themeId: get().themeId,
      background,
      showReasoning: get().showReasoning,
      fontSize: get().fontSize
    })
    set({ background: saved.background })
  },

  async setShowReasoning(showReasoning) {
    set({ showReasoning })
    const saved = await window.api.appearance.save({
      themeId: get().themeId,
      background: get().background,
      showReasoning,
      fontSize: get().fontSize
    })
    set({ showReasoning: saved.showReasoning })
  },

  async setFontSize(fontSize) {
    set({ fontSize })
    const saved = await window.api.appearance.save({
      themeId: get().themeId,
      background: get().background,
      showReasoning: get().showReasoning,
      fontSize
    })
    set({ fontSize: saved.fontSize })
  },

  async pickBackground() {
    const result = await window.api.appearance.pickBackground()
    if (!result.ok || !result.asset) {
      // 没有 message 说明是用户自己取消的，不必提示
      if (result.message) set({ message: result.message })
      return
    }

    set({ backgroundDataUrl: result.asset.dataUrl, message: null })
    await get().updateBackground({ file: result.asset.file, name: result.asset.name })
  },

  async clearBackground() {
    const saved = await window.api.appearance.clearBackground()
    set({ background: saved.background, backgroundDataUrl: null, message: null })
  },

  async importTheme() {
    const result = await window.api.theme.import()
    if (!result) return

    if (!result.ok || !result.theme) {
      set({ message: result.message ?? '导入失败' })
      return
    }

    set({ themes: [...get().themes, result.theme], message: null })
    await get().setTheme(result.theme.id)
  },

  async removeTheme(id) {
    await window.api.theme.remove(id)
    set({ themes: get().themes.filter((theme) => theme.id !== id) })

    // 删掉的正好是当前主题时回退到默认主题
    if (get().themeId === id) {
      await get().setTheme(DEFAULT_THEME_ID)
    }
  },

  dismissMessage: () => set({ message: null })
}))

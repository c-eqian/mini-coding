import { create } from 'zustand'
import type { PluginImportResult, PluginView } from '@mini-coding/shared'
import { describeError } from '@renderer/lib/errors'

interface PluginState {
  plugins: PluginView[]
  loading: boolean
  /** 拉取失败的原因；有值时界面给一行可重试的提示 */
  error: string | null
  load: () => Promise<void>
  importPlugin: () => Promise<PluginImportResult | null>
  removePlugin: (id: string) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  reveal: (id: string) => Promise<void>
}

/** 插件状态：列表与启停都经主进程落库，改动后重新拉取一次 */
export const usePluginStore = create<PluginState>((set, get) => ({
  plugins: [],
  loading: false,
  error: null,

  async load() {
    set({ loading: true })
    try {
      set({ plugins: await window.api.plugin.list(), error: null })
    } catch (error) {
      set({ error: describeError(error) })
    } finally {
      set({ loading: false })
    }
  },

  async importPlugin() {
    const result = await window.api.plugin.import()
    if (result) await get().load()
    return result
  },

  async removePlugin(id) {
    await window.api.plugin.remove(id)
    await get().load()
  },

  async setEnabled(id, enabled) {
    await window.api.plugin.setEnabled({ id, enabled })
    await get().load()
  },

  reveal: (id) => window.api.plugin.reveal(id)
}))

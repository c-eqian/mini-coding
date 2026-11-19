import { create } from 'zustand'
import type {
  ListModelConfigInput,
  ModelConfigView,
  ModelListResult,
  ProviderPreset,
  SaveModelConfigInput,
  TestModelConfigInput,
  TestResult
} from '@mini-coding/shared'
import { describeError } from '@renderer/lib/errors'

interface ModelConfigState {
  configs: ModelConfigView[]
  presets: ProviderPreset[]
  loading: boolean
  /** 拉取失败的原因；有值时界面给一行可重试的提示 */
  error: string | null
  /** 拉取模型配置与供应商预置信息 */
  load: () => Promise<void>
  save: (input: SaveModelConfigInput) => Promise<void>
  remove: (id: string) => Promise<void>
  test: (input: TestModelConfigInput) => Promise<TestResult>
  /** 按当前地址尝试获取可用模型清单 */
  listModels: (input: ListModelConfigInput) => Promise<ModelListResult>
}

/** 模型配置的界面侧状态，读写都经过主进程落库 */
export const useModelConfigStore = create<ModelConfigState>((set, get) => ({
  configs: [],
  presets: [],
  loading: false,
  error: null,

  async load() {
    set({ loading: true })
    try {
      const [configs, presets] = await Promise.all([
        window.api.modelConfig.list(),
        window.api.modelConfig.providers()
      ])
      set({ configs, presets, error: null })
    } catch (error) {
      set({ error: describeError(error) })
    } finally {
      set({ loading: false })
    }
  },

  async save(input) {
    await window.api.modelConfig.save(input)
    await get().load()
  },

  async remove(id) {
    await window.api.modelConfig.remove(id)
    await get().load()
  },

  test(input) {
    return window.api.modelConfig.test(input)
  },

  listModels(input) {
    return window.api.modelConfig.listModels(input)
  }
}))

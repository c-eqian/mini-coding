import { fetchModelList, listProviderPresets, testConnection } from '@mini-coding/llm'
import {
  idInputSchema,
  IpcChannels,
  listModelConfigInputSchema,
  saveModelConfigInputSchema,
  testModelConfigInputSchema
} from '@mini-coding/shared'
import {
  findModelConfig,
  listModelConfigs,
  removeModelConfig,
  saveModelConfig,
  toModelConfigView
} from '../storage/modelConfigRepository'
import { handle } from './handle'

/** 注册模型配置相关的 IPC 处理器 */
export function registerModelConfigIpc(): void {
  handle(IpcChannels.modelConfigList, () => listModelConfigs().map(toModelConfigView))

  handle(IpcChannels.modelConfigSave, (request) =>
    toModelConfigView(saveModelConfig(saveModelConfigInputSchema.parse(request)))
  )

  handle(IpcChannels.modelConfigRemove, (request) => {
    removeModelConfig(idInputSchema.parse(request).id)
  })

  handle(IpcChannels.modelProviderList, () => listProviderPresets())

  handle(IpcChannels.modelConfigTest, (request) => {
    const payload = testModelConfigInputSchema.parse(request)

    return testConnection(
      {
        providerId: payload.providerId,
        baseUrl: payload.baseUrl,
        apiKey: resolveApiKey(payload.id, payload.apiKey)
      },
      payload.model
    )
  })

  handle(IpcChannels.modelConfigListModels, (request) => {
    const payload = listModelConfigInputSchema.parse(request)

    return fetchModelList({
      providerId: payload.providerId,
      baseUrl: payload.baseUrl,
      apiKey: resolveApiKey(payload.id, payload.apiKey)
    })
  })
}

/** 表单里没填密钥时，回退到已保存的那一份 */
function resolveApiKey(id: string | undefined, apiKey: string | undefined): string {
  if (apiKey && apiKey.length > 0) return apiKey
  return id ? (findModelConfig(id)?.apiKey ?? '') : ''
}

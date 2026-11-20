import { z } from 'zod'

/** 联网工具的设置：默认关闭，检索后端由用户自己提供 */
export const webToolsSettingSchema = z.object({
  enabled: z.boolean(),
  /**
   * 检索服务的地址模板，`{query}` 会被替换成查询词。
   * 返回 JSON 里带 `results` 数组（title / url / content 或 snippet）即可，SearXNG 直接可用。
   */
  searchUrl: z.string()
})

export type WebToolsSetting = z.infer<typeof webToolsSettingSchema>

export function defaultWebToolsSetting(): WebToolsSetting {
  return { enabled: false, searchUrl: '' }
}

export const ipcWebSearchInputSchema = z.object({ query: z.string().min(1), limit: z.number().int().positive().max(20).optional() })
export type IpcWebSearchInput = z.infer<typeof ipcWebSearchInputSchema>

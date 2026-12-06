import { z } from 'zod'

/** 支持的模型服务协议 */
export const providerIdSchema = z.enum(['openai', 'anthropic', 'gemini', 'ollama'])

export type ProviderId = z.infer<typeof providerIdSchema>

/** 模型配置：一个供应商连接 + 该连接下可用的模型清单 */
export const modelConfigSchema = z.object({
  id: z.string(),
  providerId: providerIdSchema,
  /** 展示名称，例如“本地 Qwen” */
  label: z.string().min(1),
  /** 该连接下可用的模型标识，至少一个 */
  models: z.array(z.string().min(1)).min(1),
  /** 默认模型，必须是 models 中的一个；新建会话时用它 */
  model: z.string().min(1),
  /** 接口地址，自建服务与 Ollama 需要 */
  baseUrl: z.string().min(1),
  /** 明文密钥，仅存在于主进程内存与加密存储中 */
  apiKey: z.string(),
  /** 上下文窗口（tokens）；留空统一按 1M 估算 */
  contextWindow: z.number().int().min(1000).optional(),
  createdAt: z.number(),
  updatedAt: z.number()
})

export type ModelConfig = z.infer<typeof modelConfigSchema> & {
  /**
   * 密钥存着但解不开，常见于换过数据目录或换过机器。
   * 只在主进程内计算，不落库。
   */
  apiKeyUnreadable: boolean
}

/** 提供给渲染进程的视图：不含密钥，仅告知是否已配置 */
export const modelConfigViewSchema = modelConfigSchema.omit({ apiKey: true }).extend({
  hasApiKey: z.boolean(),
  /**
   * 配过密钥但解不开，常见于换过数据目录或换过机器。
   * 与 hasApiKey 为 false 区分开：这种情况要让用户知道重新填一次就行。
   */
  apiKeyUnreadable: z.boolean()
})

export type ModelConfigView = z.infer<typeof modelConfigViewSchema>

/** 新增 / 更新模型配置的入参 */
export const saveModelConfigInputSchema = z.object({
  /** 为空表示新增 */
  id: z.string().optional(),
  providerId: providerIdSchema,
  label: z.string().min(1),
  models: z.array(z.string().min(1)).min(1),
  model: z.string().min(1),
  baseUrl: z.string().min(1),
  /** 留空表示沿用已保存的密钥 */
  apiKey: z.string().optional(),
  /** 留空表示统一按 1M 估算窗口大小 */
  contextWindow: z.number().int().min(1000).optional()
})

export type SaveModelConfigInput = z.infer<typeof saveModelConfigInputSchema>

/** 供应商预置信息，供设置页做表单默认值 */
export const providerPresetSchema = z.object({
  id: providerIdSchema,
  label: z.string(),
  defaultBaseUrl: z.string(),
  requiresApiKey: z.boolean()
})

export type ProviderPreset = z.infer<typeof providerPresetSchema>

/** 连通性测试结果 */
export const testResultSchema = z.object({
  ok: z.boolean(),
  /** 往返耗时（毫秒） */
  latencyMs: z.number(),
  /** 失败原因，成功时为空 */
  message: z.string().optional(),
  /** 模型返回的片段，便于确认确实连通 */
  sample: z.string().optional()
})

export type TestResult = z.infer<typeof testResultSchema>

/** 连通性测试入参；带 id 且未填密钥时，复用已保存的密钥 */
export const testModelConfigInputSchema = z.object({
  id: z.string().optional(),
  providerId: providerIdSchema,
  model: z.string().min(1),
  baseUrl: z.string().min(1),
  apiKey: z.string().optional()
})

export type TestModelConfigInput = z.infer<typeof testModelConfigInputSchema>

/** 拉取模型清单的入参；带 id 且未填密钥时，复用已保存的密钥 */
export const listModelConfigInputSchema = z.object({
  id: z.string().optional(),
  providerId: providerIdSchema,
  baseUrl: z.string().min(1),
  apiKey: z.string().optional()
})

export type ListModelConfigInput = z.infer<typeof listModelConfigInputSchema>

/** 模型清单拉取结果 */
export const modelListResultSchema = z.object({
  ok: z.boolean(),
  /** 可用的模型标识 */
  models: z.array(z.string()),
  /** 失败原因，成功时为空 */
  message: z.string().optional()
})

export type ModelListResult = z.infer<typeof modelListResultSchema>

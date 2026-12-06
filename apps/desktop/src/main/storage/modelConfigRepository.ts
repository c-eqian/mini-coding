import { randomUUID } from 'node:crypto'
import {
  saveModelConfigInputSchema,
  type ModelConfig,
  type ModelConfigView,
  type ProviderId,
  type SaveModelConfigInput
} from '@mini-coding/shared'
import { decryptSecret, encryptSecret, isSecretUnreadable } from '../secrets'
import { getDatabase } from './database'

interface ModelConfigRow {
  id: string
  provider_id: ProviderId
  label: string
  models: string | null
  model: string
  base_url: string
  api_key: string
  context_window: number | null
  created_at: number
  updated_at: number
}

function toModelConfig(row: ModelConfigRow): ModelConfig {
  // 兼容早期只有单个模型的数据
  const parsed = row.models ? (JSON.parse(row.models) as string[]) : []
  const models = parsed.length > 0 ? parsed : [row.model]

  return {
    id: row.id,
    providerId: row.provider_id,
    label: row.label,
    models,
    // 默认模型必须落在清单里，否则退回第一个
    model: models.includes(row.model) ? row.model : models[0],
    baseUrl: row.base_url,
    apiKey: decryptSecret(row.api_key),
    contextWindow: row.context_window ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    apiKeyUnreadable: isSecretUnreadable(row.api_key)
  }
}

/** 去掉密钥，仅保留「是否已配置」的标记，供渲染进程使用 */
export function toModelConfigView(config: ModelConfig): ModelConfigView {
  return {
    id: config.id,
    providerId: config.providerId,
    label: config.label,
    models: config.models,
    model: config.model,
    baseUrl: config.baseUrl,
    contextWindow: config.contextWindow,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
    hasApiKey: config.apiKey.length > 0,
    apiKeyUnreadable: config.apiKeyUnreadable
  }
}

export function listModelConfigs(): ModelConfig[] {
  // 时间戳可能撞在同一毫秒上，用插入顺序兜底保证顺序稳定
  const rows = getDatabase()
    .prepare('SELECT * FROM model_configs ORDER BY updated_at DESC, rowid DESC')
    .all() as ModelConfigRow[]

  return rows.map(toModelConfig)
}

export function findModelConfig(id: string): ModelConfig | null {
  const row = getDatabase().prepare('SELECT * FROM model_configs WHERE id = ?').get(id) as
    | ModelConfigRow
    | undefined

  return row ? toModelConfig(row) : null
}

/** 去重后的模型清单与落在清单内的默认模型 */
function normalizeModels(payload: SaveModelConfigInput): { models: string[]; model: string } {
  const models = [...new Set(payload.models.map((item) => item.trim()).filter(Boolean))]
  if (models.length === 0) throw new Error('至少要配置一个模型')

  const model = models.includes(payload.model) ? payload.model : models[0]
  return { models, model }
}

/** 新增或更新模型配置；入参未带 apiKey 时沿用已保存的密钥 */
export function saveModelConfig(input: SaveModelConfigInput): ModelConfig {
  const payload = saveModelConfigInputSchema.parse(input)
  const { models, model } = normalizeModels(payload)
  const database = getDatabase()
  const now = Date.now()

  if (payload.id) {
    const existingRow = database
      .prepare('SELECT api_key FROM model_configs WHERE id = ?')
      .get(payload.id) as { api_key: string } | undefined

    if (!existingRow) {
      throw new Error(`模型配置不存在：${payload.id}`)
    }

    const apiKey = payload.apiKey ? encryptSecret(payload.apiKey) : existingRow.api_key

    database
      .prepare(
        `UPDATE model_configs
            SET provider_id = ?, label = ?, models = ?, model = ?, base_url = ?, api_key = ?,
                context_window = ?, updated_at = ?
          WHERE id = ?`
      )
      .run(
        payload.providerId,
        payload.label,
        JSON.stringify(models),
        model,
        payload.baseUrl,
        apiKey,
        payload.contextWindow ?? null,
        now,
        payload.id
      )

    const updated = findModelConfig(payload.id)
    if (!updated) {
      throw new Error(`模型配置不存在：${payload.id}`)
    }
    return updated
  }

  const config = {
    id: randomUUID(),
    providerId: payload.providerId,
    label: payload.label,
    models,
    model,
    baseUrl: payload.baseUrl,
    apiKey: encryptSecret(payload.apiKey ?? ''),
    contextWindow: payload.contextWindow,
    createdAt: now,
    updatedAt: now
  }

  database
    .prepare(
      `INSERT INTO model_configs
         (id, provider_id, label, models, model, base_url, api_key, context_window, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      config.id,
      config.providerId,
      config.label,
      JSON.stringify(config.models),
      config.model,
      config.baseUrl,
      config.apiKey,
      config.contextWindow ?? null,
      config.createdAt,
      config.updatedAt
    )

  // 读回来再返回，这样带上的都是落库后的真实状态
  const created = findModelConfig(config.id)
  if (!created) throw new Error('保存模型配置失败')
  return created
}

export function removeModelConfig(id: string): void {
  getDatabase().prepare('DELETE FROM model_configs WHERE id = ?').run(id)
}

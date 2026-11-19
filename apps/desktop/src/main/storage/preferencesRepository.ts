import { getDatabase } from './database'

interface PreferenceRow {
  key: string
  value: string
}

/**
 * 读取一项界面偏好。
 * 解析失败时返回 null，交由调用方回退到默认值，不让脏数据阻断启动。
 */
export function readPreference<T>(key: string): T | null {
  const row = getDatabase().prepare('SELECT key, value FROM preferences WHERE key = ?').get(key) as
    | PreferenceRow
    | undefined

  if (!row) return null

  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}

export function writePreference(key: string, value: unknown): void {
  getDatabase()
    .prepare(
      `INSERT INTO preferences (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, JSON.stringify(value))
}

/** 删掉一项偏好；不存在时什么也不做 */
export function removePreference(key: string): void {
  getDatabase().prepare('DELETE FROM preferences WHERE key = ?').run(key)
}

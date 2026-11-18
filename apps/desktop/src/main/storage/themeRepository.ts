import type { ThemePackage } from '@mini-coding/shared'
import { getDatabase } from './database'

interface ThemeRow {
  id: string
  name: string
  author: string
  version: string
  appearance: string
  tokens: string
}

function toTheme(row: ThemeRow): ThemePackage {
  return {
    id: row.id,
    name: row.name,
    author: row.author,
    version: row.version,
    appearance: row.appearance === 'light' ? 'light' : 'dark',
    tokens: JSON.parse(row.tokens) as ThemePackage['tokens']
  }
}

/** 列出用户导入的主题，按导入时间倒序 */
export function listImportedThemes(): ThemePackage[] {
  const rows = getDatabase()
    .prepare('SELECT * FROM themes ORDER BY created_at DESC, rowid DESC')
    .all() as ThemeRow[]

  return rows.map(toTheme)
}

export function findImportedTheme(id: string): ThemePackage | null {
  const row = getDatabase().prepare('SELECT * FROM themes WHERE id = ?').get(id) as
    | ThemeRow
    | undefined

  return row ? toTheme(row) : null
}

/** 写入或覆盖一个导入主题 */
export function saveImportedTheme(theme: ThemePackage): void {
  getDatabase()
    .prepare(
      `INSERT INTO themes (id, name, author, version, appearance, tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         author = excluded.author,
         version = excluded.version,
         appearance = excluded.appearance,
         tokens = excluded.tokens`
    )
    .run(
      theme.id,
      theme.name,
      theme.author,
      theme.version,
      theme.appearance,
      JSON.stringify(theme.tokens),
      Date.now()
    )
}

export function removeImportedTheme(id: string): void {
  getDatabase().prepare('DELETE FROM themes WHERE id = ?').run(id)
}

import { readFile } from 'node:fs/promises'
import {
  BUILTIN_THEMES,
  DEFAULT_THEME_ID,
  describeValidationError,
  findBuiltinTheme,
  themePackageSchema,
  type ThemeImportResult,
  type ThemePackage,
  type ThemeView
} from '@mini-coding/shared'
import {
  findImportedTheme,
  listImportedThemes,
  removeImportedTheme,
  saveImportedTheme
} from '../storage/themeRepository'

/** 内置主题在前、导入主题在后，设置页按这个顺序展示 */
export function listThemes(): ThemeView[] {
  return [
    ...BUILTIN_THEMES.map((theme) => ({ ...theme, builtin: true })),
    ...listImportedThemes().map((theme) => ({ ...theme, builtin: false }))
  ]
}

export function findTheme(id: string): ThemePackage | null {
  return findBuiltinTheme(id) ?? findImportedTheme(id)
}

/** 主题不可用（例如导入的主题已被删除）时回退到默认主题 */
export function resolveThemeId(id: string | undefined): string {
  if (id && findTheme(id)) return id
  return DEFAULT_THEME_ID
}

/**
 * 从文件导入主题。
 * 只做「读文件 → 校验 → 入库」，选择文件由 IPC 层负责，便于单独验证这段逻辑。
 */
export async function importTheme(filePath: string): Promise<ThemeImportResult> {
  let raw: string
  try {
    raw = await readFile(filePath, 'utf8')
  } catch {
    return { ok: false, theme: null, message: '读取文件失败，请确认文件仍然存在' }
  }

  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return { ok: false, theme: null, message: '不是合法的 JSON 文件' }
  }

  const parsed = themePackageSchema.safeParse(data)
  if (!parsed.success) {
    return { ok: false, theme: null, message: describeValidationError(parsed.error) }
  }

  if (findBuiltinTheme(parsed.data.id)) {
    return { ok: false, theme: null, message: `标识 ${parsed.data.id} 与内置主题重名，请改一个` }
  }

  saveImportedTheme(parsed.data)
  return { ok: true, theme: { ...parsed.data, builtin: false } }
}

export function removeTheme(id: string): void {
  if (findBuiltinTheme(id)) {
    throw new Error('内置主题不能删除')
  }

  removeImportedTheme(id)
}

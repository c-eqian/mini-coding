import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app } from 'electron'
import {
  appearanceSettingsSchema,
  DEFAULT_BACKGROUND,
  DEFAULT_THEME_ID,
  imageMimeOf,
  type AppearanceSettings,
  type AppearanceView,
  type BackgroundAsset
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { resolveThemeId } from './themeService'

const APPEARANCE_KEY = 'appearance'

/** 背景图要转成数据地址送进渲染进程，太大会明显拖慢启动 */
const MAX_BACKGROUND_BYTES = 12 * 1024 * 1024

/** 背景图与主题资源的存放目录 */
export function backgroundDirectory(): string {
  return join(app.getPath('userData'), 'themes')
}

function defaultSettings(): AppearanceSettings {
  return {
    themeId: DEFAULT_THEME_ID,
    background: { ...DEFAULT_BACKGROUND },
    showReasoning: false,
    fontSize: 'default'
  }
}

/** 读取外观设置；任何一项不合法都退回默认值，不让脏数据卡住启动 */
function readSettings(): AppearanceSettings {
  const parsed = appearanceSettingsSchema.safeParse(readPreference<AppearanceSettings>(APPEARANCE_KEY))
  if (!parsed.success) return defaultSettings()

  return {
    themeId: resolveThemeId(parsed.data.themeId),
    background: parsed.data.background,
    showReasoning: parsed.data.showReasoning,
    fontSize: parsed.data.fontSize
  }
}

async function readBackgroundDataUrl(file: string | null): Promise<string | null> {
  if (!file) return null

  const target = join(backgroundDirectory(), file)
  try {
    const info = await stat(target)
    if (!info.isFile() || info.size > MAX_BACKGROUND_BYTES) return null

    const binary = await readFile(target)
    return `data:${imageMimeOf(target) ?? 'image/png'};base64,${binary.toString('base64')}`
  } catch {
    // 文件被手工删掉时按未启用处理
    return null
  }
}

export async function loadAppearance(): Promise<AppearanceView> {
  const settings = readSettings()

  return {
    ...settings,
    backgroundDataUrl: await readBackgroundDataUrl(settings.background.file)
  }
}

export function saveAppearance(input: AppearanceSettings): AppearanceSettings {
  const parsed = appearanceSettingsSchema.parse(input)
  const settings: AppearanceSettings = {
    themeId: resolveThemeId(parsed.themeId),
    background: parsed.background,
    showReasoning: parsed.showReasoning,
    fontSize: parsed.fontSize
  }

  writePreference(APPEARANCE_KEY, settings)
  return settings
}

/** 把选中的图片复制进应用数据目录，并返回可直接展示的数据地址 */
export async function storeBackground(sourcePath: string): Promise<BackgroundAsset> {
  const mime = imageMimeOf(sourcePath)
  if (!mime) throw new Error('只支持 png / jpg / webp / gif / bmp / svg 图片')

  const info = await stat(sourcePath)
  if (info.size > MAX_BACKGROUND_BYTES) {
    throw new Error(`图片过大（${Math.round(info.size / 1024 / 1024)} MB），请换一张小于 12 MB 的`)
  }

  const extension = sourcePath.slice(sourcePath.lastIndexOf('.') + 1).toLowerCase()
  const file = `background.${extension}`
  const directory = backgroundDirectory()
  await mkdir(directory, { recursive: true })

  // 换了扩展名就清掉旧文件，避免数据目录里越堆越多
  const previous = readSettings().background.file
  if (previous && previous !== file) {
    await rm(join(directory, previous), { force: true })
  }

  const target = join(directory, file)
  await copyFile(sourcePath, target)

  const binary = await readFile(target)
  return { file, name: basename(sourcePath), dataUrl: `data:${mime};base64,${binary.toString('base64')}` }
}

/** 关闭背景、删除已复制的图片，并返回重置后的设置 */
export async function removeBackground(): Promise<AppearanceSettings> {
  const settings = readSettings()
  const { file } = settings.background

  if (file) {
    await rm(join(backgroundDirectory(), file), { force: true })
  }

  return saveAppearance({
    themeId: settings.themeId,
    background: { ...DEFAULT_BACKGROUND },
    showReasoning: settings.showReasoning,
    fontSize: settings.fontSize
  })
}

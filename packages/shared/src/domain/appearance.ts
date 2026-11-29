import { z } from 'zod'

/** 背景图的铺满方式 */
export const backgroundFillSchema = z
  .string()
  .refine(
    (value): value is 'cover' | 'contain' | 'repeat' =>
      value === 'cover' || value === 'contain' || value === 'repeat',
    { message: '只能取 cover、contain 或 repeat' }
  )

export type BackgroundFill = z.infer<typeof backgroundFillSchema>

/** 背景图设置；file 为空表示不启用背景 */
export const backgroundSettingsSchema = z.object({
  /** 应用数据目录下的文件名 */
  file: z.string().nullable(),
  /** 导入时的原文件名，仅用于展示 */
  name: z.string().nullable(),
  fill: backgroundFillSchema,
  /** 模糊半径（像素），让背景不至于干扰阅读 */
  blur: z.number().min(0).max(40),
  /** 背景图自身的不透明度 */
  opacity: z.number().min(0).max(1),
  /** 遮罩强度：越大背景越暗，前景文字越清楚 */
  dim: z.number().min(0).max(0.9)
})

export type BackgroundSettings = z.infer<typeof backgroundSettingsSchema>

/** 未启用背景时的默认值 */
export const DEFAULT_BACKGROUND: BackgroundSettings = {
  file: null,
  name: null,
  fill: 'cover',
  blur: 0,
  opacity: 1,
  dim: 0.35
}

/** 界面字号档位；只影响文字大小，间距与控件尺寸保持不变 */
export const FONT_SIZES = ['default', 'medium', 'large'] as const

export type FontSize = (typeof FONT_SIZES)[number]

/** 外观设置：当前主题 + 背景图 + 对话展示开关 */
export const appearanceSettingsSchema = z.object({
  themeId: z.string().min(1),
  background: backgroundSettingsSchema,
  /** 对话里是否显示模型的思考过程；默认不显示，需要时在设置里打开 */
  showReasoning: z.boolean().default(false),
  /** 界面字号；默认档保持原有尺寸 */
  fontSize: z.enum(FONT_SIZES).default('default')
})

export type AppearanceSettings = z.infer<typeof appearanceSettingsSchema>

/** 外观设置视图；背景图以数据地址下发，渲染进程不必再访问文件系统 */
export const appearanceViewSchema = appearanceSettingsSchema.extend({
  backgroundDataUrl: z.string().nullable()
})

export type AppearanceView = z.infer<typeof appearanceViewSchema>

/** 导入背景图的结果 */
export const backgroundAssetSchema = z.object({
  file: z.string(),
  name: z.string(),
  dataUrl: z.string()
})

export type BackgroundAsset = z.infer<typeof backgroundAssetSchema>

/** 选择背景图的结果；ok 为 false 且没有 message 表示用户取消了选择 */
export const backgroundPickResultSchema = z.object({
  ok: z.boolean(),
  asset: backgroundAssetSchema.nullable(),
  message: z.string().optional()
})

export type BackgroundPickResult = z.infer<typeof backgroundPickResultSchema>

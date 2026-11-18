import { z } from 'zod'

/** 明暗外观，交给原生控件与滚动条判断配色 */
const appearanceSchema = z
  .string()
  .refine((value): value is 'dark' | 'light' => value === 'dark' || value === 'light', {
    message: '只能取 dark 或 light'
  })

/** HSL 通道值，形如 "240 6% 8%"；渲染层再拼成 hsl(...) 使用 */
const hslChannelSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d+)?\s+\d{1,3}(\.\d+)?%\s+\d{1,3}(\.\d+)?%$/, {
    message: '需形如 "240 6% 8%"'
  })

/** 主题可覆盖的颜色令牌，键名与 globals.css 中的 CSS 变量一一对应 */
export const themeTokensSchema = z.object({
  surface: hslChannelSchema,
  surfaceRaised: hslChannelSchema,
  surfaceHover: hslChannelSchema,
  border: hslChannelSchema,
  fg: hslChannelSchema,
  fgMuted: hslChannelSchema,
  primary: hslChannelSchema,
  primaryFg: hslChannelSchema
})

export type ThemeTokens = z.infer<typeof themeTokensSchema>

/** 主题包：内置主题与用户导入的主题共用这一形状 */
export const themePackageSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, {
    message: '只能用半角小写字母、数字和连字符，且以字母或数字开头'
  }),
  name: z.string().min(1, { message: '不能为空' }),
  author: z.string().default(''),
  version: z.string().default('1.0.0'),
  appearance: appearanceSchema,
  tokens: themeTokensSchema
})

export type ThemePackage = z.infer<typeof themePackageSchema>

/** 设置页使用的主题条目，附上是否为内置以决定能否删除 */
export const themeViewSchema = themePackageSchema.extend({ builtin: z.boolean() })

export type ThemeView = z.infer<typeof themeViewSchema>

/** 导入结果；失败时用 message 说明是哪一项不合法 */
export const themeImportResultSchema = z.object({
  ok: z.boolean(),
  theme: themeViewSchema.nullable(),
  message: z.string().optional()
})

export type ThemeImportResult = z.infer<typeof themeImportResultSchema>

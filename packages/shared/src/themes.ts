import type { ThemePackage } from './domain'

/** 深空主题：既是内置主题的第一项，也是读取不到用户选择时的默认主题 */
const midnight: ThemePackage = {
  id: 'midnight',
  name: '深空',
  author: 'mini-coding',
  version: '1.0.0',
  appearance: 'dark',
  tokens: {
    surface: '240 6% 8%',
    surfaceRaised: '240 5% 11%',
    surfaceHover: '240 5% 17%',
    border: '240 5% 20%',
    fg: '240 10% 96%',
    fgMuted: '240 5% 58%',
    primary: '252 82% 64%',
    primaryFg: '0 0% 100%'
  }
}

/** 日光主题：浅色，适合白天长时间阅读 */
const daylight: ThemePackage = {
  id: 'daylight',
  name: '日光',
  author: 'mini-coding',
  version: '1.0.0',
  appearance: 'light',
  tokens: {
    surface: '240 20% 99%',
    surfaceRaised: '0 0% 100%',
    surfaceHover: '240 12% 95%',
    border: '240 10% 88%',
    fg: '240 10% 12%',
    fgMuted: '240 5% 45%',
    primary: '252 82% 58%',
    primaryFg: '0 0% 100%'
  }
}

/** 海港主题：深色偏青，配色更冷一些 */
const harbor: ThemePackage = {
  id: 'harbor',
  name: '海港',
  author: 'mini-coding',
  version: '1.0.0',
  appearance: 'dark',
  tokens: {
    surface: '200 22% 9%',
    surfaceRaised: '200 20% 12%',
    surfaceHover: '200 18% 18%',
    border: '200 16% 22%',
    fg: '195 20% 95%',
    fgMuted: '200 12% 58%',
    primary: '189 85% 52%',
    primaryFg: '200 30% 8%'
  }
}

/**
 * 随应用分发的内置主题，只覆盖颜色令牌，布局与排版仍由 globals.css 决定。
 * 用户导入的主题不存在这里，而是在数据库的 themes 表里。
 */
export const BUILTIN_THEMES: ThemePackage[] = [midnight, daylight, harbor]

export const DEFAULT_THEME = midnight

export const DEFAULT_THEME_ID = midnight.id

/** 状态栏的明暗切换在深色与浅色两套内置主题之间来回 */
export const LIGHT_THEME_ID = daylight.id

export function findBuiltinTheme(id: string): ThemePackage | null {
  return BUILTIN_THEMES.find((theme) => theme.id === id) ?? null
}

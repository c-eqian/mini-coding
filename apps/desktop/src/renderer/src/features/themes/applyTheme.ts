import type { ThemePackage, ThemeTokens } from '@mini-coding/shared'

/** 颜色令牌到 CSS 变量的映射，变量名与 globals.css 保持一致 */
const TOKEN_VARIABLES: Record<keyof ThemeTokens, string> = {
  surface: '--color-surface',
  surfaceRaised: '--color-surface-raised',
  surfaceHover: '--color-surface-hover',
  border: '--color-border',
  fg: '--color-fg',
  fgMuted: '--color-fg-muted',
  primary: '--color-primary',
  primaryFg: '--color-primary-fg'
}

/** 启用背景图后面板转为半透明，好让背景透出来 */
const SURFACE_ALPHA_WITH_BACKGROUND = 0.82

/**
 * 把主题令牌写到根节点上。
 * 变量走行内样式，优先级高于 globals.css 里的默认值，换肤不需要重新生成样式表。
 */
export function applyTheme(theme: ThemePackage, hasBackground: boolean): void {
  const root = document.documentElement

  for (const [token, variable] of Object.entries(TOKEN_VARIABLES) as [keyof ThemeTokens, string][]) {
    root.style.setProperty(variable, theme.tokens[token])
  }

  root.style.setProperty(
    '--surface-alpha',
    hasBackground ? String(SURFACE_ALPHA_WITH_BACKGROUND) : '1'
  )
  root.style.colorScheme = theme.appearance
  // 留一个可观察的标记，便于排查当前生效的是哪个主题
  root.dataset.theme = theme.id
}

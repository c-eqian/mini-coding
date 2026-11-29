import { useEffect } from 'react'
import { BUILTIN_THEMES } from '@mini-coding/shared'
import { cn } from './lib/cn'
import { useAppShortcuts } from './lib/shortcuts'
import { TitleBar } from './layout/TitleBar'
import { StatusBar } from './layout/StatusBar'
import { ThreeColumnLayout } from './layout/ThreeColumnLayout'
import { UpdateDialog } from './layout/UpdateDialog'
import { applyTheme } from './features/themes/applyTheme'
import { useAppearanceStore } from './stores/appearance'

/** 应用根组件：自实现标题栏 + 三栏主体 + 底部状态栏 */
export function App() {
  const loadAppearance = useAppearanceStore((state) => state.load)
  const themes = useAppearanceStore((state) => state.themes)
  const themeId = useAppearanceStore((state) => state.themeId)
  const hasBackground = useAppearanceStore((state) => state.backgroundDataUrl !== null)
  const fontSize = useAppearanceStore((state) => state.fontSize)

  useAppShortcuts()

  useEffect(() => {
    void loadAppearance()
  }, [loadAppearance])

  // 字号档位挂在 html 上，CSS 变量据此取值；与颜色令牌分开，改字号不必重算主题
  useEffect(() => {
    document.documentElement.dataset.fontSize = fontSize
  }, [fontSize])

  // 主题列表还没读回来时先用内置的第一项兜底，避免首帧没有配色
  const theme = themes.find((item) => item.id === themeId) ?? BUILTIN_THEMES[0]

  useEffect(() => {
    applyTheme(theme, hasBackground)
  }, [theme, hasBackground])

  return (
    // 启用背景图时这里不再铺底色：标题栏、侧栏、对话区、状态栏各自会铺一层，
    // 多叠一层会让背景图几乎透不出来
    <div
      className={cn(
        'flex h-full flex-col overflow-hidden text-fg',
        !hasBackground && 'bg-surface'
      )}
    >
      <TitleBar />
      <ThreeColumnLayout />
      <StatusBar />
      <UpdateDialog />
    </div>
  )
}

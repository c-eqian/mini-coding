import { useAppearanceStore } from '@renderer/stores/appearance'

/** 模糊会让边缘发虚，稍微放大一点把虚边推出视口 */
const BLUR_SCALE = 1.06

/**
 * 背景图层。
 * 挂在应用容器之外、固定铺满视口，面板半透明时就能透出背景。
 */
export function ThemeBackground() {
  const background = useAppearanceStore((state) => state.background)
  const dataUrl = useAppearanceStore((state) => state.backgroundDataUrl)

  if (!dataUrl) return null

  const { fill, blur, opacity, dim } = background

  return (
    // 用负的 z-index 压到所有面板之下。
    // 若用 z-index: 0，定位元素层会盖在静态元素（如状态栏）的底色之上，
    // 那些区域的背景图就会「没被压暗」地露出来。
    <div
      aria-hidden="true"
      data-testid="theme-background"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${dataUrl})`,
          backgroundSize: fill === 'repeat' ? 'auto' : fill,
          backgroundRepeat: fill === 'repeat' ? 'repeat' : 'no-repeat',
          backgroundPosition: 'center',
          filter: blur > 0 ? `blur(${blur}px)` : undefined,
          transform: blur > 0 ? `scale(${BLUR_SCALE})` : undefined,
          opacity
        }}
      />

      {dim > 0 && (
        // 遮罩用主题的底色，浅色主题下是提亮、深色主题下是压暗，两边都保得住可读性
        <div
          className="absolute inset-0"
          style={{ backgroundColor: `hsl(var(--color-surface) / ${dim})` }}
        />
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'

interface ImageLightboxProps {
  /** 图片地址；为 null 时不渲染 */
  src: string | null
  alt: string
  onClose: () => void
}

/** 小图至少显示到这个宽度，截图类图片否则看不清 */
const MIN_DISPLAY_WIDTH = 480
/** 放大倍数的上限，再大就糊了 */
const MAX_UPSCALE = 2

/**
 * 点击缩略图后的放大预览。
 * 小图按比例放大到看得清，大图保持原尺寸由视口约束；Esc 或点空白处关闭。
 */
export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  /** 需要放大时的显示宽度；null 表示按原尺寸 */
  const [displayWidth, setDisplayWidth] = useState<number | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  // Esc 关闭；捕获阶段拦下，免得同时关掉设置之类的弹层
  useEffect(() => {
    if (!src) return

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [src, onClose])

  useEffect(() => {
    setDisplayWidth(null)

    // 图片命中缓存时 onLoad 可能不触发，这里补一次尺寸测量
    const node = imgRef.current
    if (node?.complete && node.naturalWidth) {
      measure(node.naturalWidth)
    }
  }, [src])

  if (!src) return null

  /** 只有偏小的图需要放大，避免小截图看不清 */
  function measure(naturalWidth: number): void {
    if (!naturalWidth || naturalWidth >= MIN_DISPLAY_WIDTH) return
    setDisplayWidth(Math.min(MIN_DISPLAY_WIDTH, naturalWidth * MAX_UPSCALE))
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 flex items-center justify-center p-8"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/80" aria-hidden="true" />

      <button
        type="button"
        aria-label="关闭预览"
        title="关闭预览"
        className="absolute right-4 top-4 z-20 grid h-8 w-8 place-items-center rounded-md bg-black/50 text-white/80 transition-colors hover:bg-black/70 hover:text-white"
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
      >
        <X size={16} />
      </button>

      <motion.img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={(event) => measure(event.currentTarget.naturalWidth)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
        // 给宽度而不是 transform：max-w/max-h 才会按放大后的尺寸参与约束，不会溢出视口
        style={displayWidth === null ? undefined : { width: displayWidth }}
        className="relative z-10 max-h-full max-w-full rounded-md object-contain shadow-2xl"
        // 点图片本身也别关掉，只有点空白处才关
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  )
}

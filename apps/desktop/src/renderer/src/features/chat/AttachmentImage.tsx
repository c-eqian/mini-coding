import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { ImageLightbox } from '@renderer/components/ui/ImageLightbox'

interface AttachmentImageProps {
  /** 消息里写的相对引用，形如 attachments/<会话>/<文件> */
  reference: string
  alt: string
}

/** 缩略图高度；点开才看原图 */
const THUMB_HEIGHT = 120

/**
 * 消息正文里的附件图片。
 * 正文存的是相对路径（attachments/…），渲染进程的基址在 out/renderer/ 下，
 * 直接当 src 会 404，所以交给主进程读出内容再换成数据地址。
 * 显示上与输入框的待发送图片保持一致：小缩略图，点击放大。
 */
export function AttachmentImage({ reference, alt }: AttachmentImageProps) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [previewing, setPreviewing] = useState(false)

  useEffect(() => {
    let alive = true
    setFailed(false)

    void window.api.attachment
      .read(reference)
      .then((dataUrl) => {
        if (!alive) return
        if (dataUrl) setSrc(dataUrl)
        else setFailed(true)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })

    return () => {
      alive = false
    }
  }, [reference])

  if (failed) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-dashed border-border px-2 py-1 text-meta text-fg-muted">
        <ImageOff size={12} />
        图片已不可用
      </span>
    )
  }

  if (!src) {
    return (
      <span
        className="inline-block animate-pulse rounded-md bg-surface-hover"
        style={{ width: THUMB_HEIGHT, height: THUMB_HEIGHT }}
      />
    )
  }

  return (
    <>
      <button
        type="button"
        aria-label="查看大图"
        title="点击查看大图"
        onClick={() => setPreviewing(true)}
        className="block shrink-0 overflow-hidden rounded-md border border-border transition-opacity hover:opacity-85"
        style={{ height: THUMB_HEIGHT }}
      >
        <img src={src} alt={alt} className="h-full w-auto max-w-full object-contain" />
      </button>

      <ImageLightbox
        src={previewing ? src : null}
        alt={alt}
        onClose={() => setPreviewing(false)}
      />
    </>
  )
}

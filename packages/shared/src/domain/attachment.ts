import { z } from 'zod'

/** 附件在项目里的相对前缀：消息文本中用 ![图片](attachments/<会话>/<文件>) 引用 */
export const ATTACHMENT_PREFIX = 'attachments/'

export const attachmentSaveInputSchema = z.object({
  sessionId: z.string().min(1),
  /** 用户选中的本地图片路径 */
  path: z.string().min(1)
})

export type AttachmentSaveInput = z.infer<typeof attachmentSaveInputSchema>

export const attachmentSaveResultSchema = z.object({
  /** 存进附件目录后的引用 */
  ref: z.string(),
  /** 直接插进输入框的 markdown */
  markdown: z.string()
})

export type AttachmentSaveResult = z.infer<typeof attachmentSaveResultSchema>

/** 允许作为图片发送的扩展名 */
export const IMAGE_MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

/** 粘贴入口拿到的是 MIME，需要反查扩展名；由 IMAGE_MEDIA_TYPES 反转，避免两处维护 */
export const EXTENSION_BY_MIME: Record<string, string> = Object.fromEntries(
  Object.entries(IMAGE_MEDIA_TYPES).map(([extension, mime]) => [mime, extension])
)

/** 单张附件的体积上限：剪贴板里可能是一张很大的截图 */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

/** 从剪贴板等内存来源保存图片；bytes 走结构化克隆，不必转 base64 */
export const attachmentSaveBytesInputSchema = z.object({
  sessionId: z.string().min(1),
  bytes: z.instanceof(Uint8Array),
  /** 例如 image/png */
  mimeType: z.string().min(1)
})

export type AttachmentSaveBytesInput = z.infer<typeof attachmentSaveBytesInputSchema>

/** 把附件引用换成可直接显示的地址；读不到时返回 null */
export const attachmentReadInputSchema = z.object({
  ref: z.string().min(1)
})

export type AttachmentReadInput = z.infer<typeof attachmentReadInputSchema>

export function isImagePath(path: string): boolean {
  const lower = path.toLowerCase()
  return Object.keys(IMAGE_MEDIA_TYPES).some((extension) => lower.endsWith(extension))
}

/** 取出文本里引用的附件路径 */
export function extractImageRefs(text: string): string[] {
  const refs: string[] = []
  const pattern = /!\[[^\]]*\]\(([^)]+)\)/g

  let match = pattern.exec(text)
  while (match) {
    const ref = match[1].trim()
    if (ref.startsWith(ATTACHMENT_PREFIX)) refs.push(ref)
    match = pattern.exec(text)
  }

  return refs
}

/** 交给模型时把图片引用摘掉，避免模型把路径当成要读的文件 */
export function stripImageRefs(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\(([^)]+)\)/g, (whole, ref: string) =>
      ref.trim().startsWith(ATTACHMENT_PREFIX) ? '' : whole
    )
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

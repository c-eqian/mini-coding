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

import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { app } from 'electron'
import {
  ATTACHMENT_PREFIX,
  EXTENSION_BY_MIME,
  IMAGE_MEDIA_TYPES,
  MAX_ATTACHMENT_BYTES
} from '@mini-coding/shared'

/** 附件统一放在 userData 下，跟着应用数据走 */
function attachmentRoot(): string {
  return join(app.getPath('userData'), 'attachments')
}

/**
 * 按内容哈希落盘，返回消息里的引用。
 * 选文件与粘贴两条入口共用它——内容相同即同一路径，天然去重。
 */
async function persistImage(sessionId: string, bytes: Buffer, extension: string): Promise<string> {
  const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}${extension}`
  const directory = join(attachmentRoot(), sessionId)

  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, name), bytes)

  return `${ATTACHMENT_PREFIX}${sessionId}/${name}`
}

/**
 * 把选中的图片复制进附件目录，返回消息文本里要插入的引用。
 * 内容相同的图片自然去重，因为文件名取的是内容哈希。
 */
export async function saveAttachment(sessionId: string, sourcePath: string): Promise<string> {
  const extension = extname(sourcePath).toLowerCase()
  if (!IMAGE_MEDIA_TYPES[extension]) {
    throw new Error('只支持 png / jpg / jpeg / webp / gif 图片')
  }

  return persistImage(sessionId, await readFile(sourcePath), extension)
}

/**
 * 从内存字节保存图片（粘贴来源）。
 * 剪贴板里的图没有文件路径，只能由渲染进程把 bitmap 传过来。
 */
export async function saveAttachmentBytes(
  sessionId: string,
  bytes: Uint8Array,
  mimeType: string
): Promise<string> {
  const extension = EXTENSION_BY_MIME[mimeType]
  if (!extension) throw new Error('只支持 png / jpg / jpeg / webp / gif 图片')

  if (bytes.byteLength === 0) throw new Error('图片内容为空')
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error(`图片超过 ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)}MB 上限`)
  }

  return persistImage(sessionId, Buffer.from(bytes), extension)
}

/**
 * 读出附件内容。
 * 只认附件目录下的图片：引用是写在消息文本里的，不能让任意路径借它进入请求。
 */
export async function readAttachment(
  ref: string
): Promise<{ mediaType: string; data: string } | null> {
  if (!ref.startsWith(ATTACHMENT_PREFIX)) return null

  const root = resolve(attachmentRoot())
  const target = resolve(root, ref.slice(ATTACHMENT_PREFIX.length))
  if (target !== root && !target.startsWith(`${root}${sep}`)) return null

  const mediaType = IMAGE_MEDIA_TYPES[extname(target).toLowerCase()]
  if (!mediaType) return null

  const bytes = await readFile(target).catch(() => null)
  return bytes ? { mediaType, data: bytes.toString('base64') } : null
}

/**
 * 把附件引用转成可直接喂给 <img> 的数据地址。
 * 消息里存的是相对路径（attachments/…），渲染进程的基址在 out/renderer/ 下，
 * 直接当 src 会 404，所以由主进程读出内容再编码。
 */
export async function readAttachmentDataUrl(ref: string): Promise<string | null> {
  const image = await readAttachment(ref)
  if (!image) return null

  return `data:${image.mediaType};base64,${image.data}`
}

/**
 * 会话被删除时回收它的附件目录。
 * 目录可能从未创建过，删不掉也不算错。
 */
export async function removeAttachmentsForSession(sessionId: string): Promise<void> {
  const root = resolve(attachmentRoot())
  const target = resolve(root, sessionId)
  if (target !== root && !target.startsWith(`${root}${sep}`)) return

  await rm(target, { recursive: true, force: true }).catch(() => undefined)
}

import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { app } from 'electron'
import { ATTACHMENT_PREFIX, IMAGE_MEDIA_TYPES } from '@mini-coding/shared'

/** 附件统一放在 userData 下，跟着应用数据走 */
function attachmentRoot(): string {
  return join(app.getPath('userData'), 'attachments')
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

  const bytes = await readFile(sourcePath)
  const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}${extension}`
  const directory = join(attachmentRoot(), sessionId)

  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, name), bytes)

  return `${ATTACHMENT_PREFIX}${sessionId}/${name}`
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
 * 会话被删除时回收它的附件目录。
 * 目录可能从未创建过，删不掉也不算错。
 */
export async function removeAttachmentsForSession(sessionId: string): Promise<void> {
  const root = resolve(attachmentRoot())
  const target = resolve(root, sessionId)
  if (target !== root && !target.startsWith(`${root}${sep}`)) return

  await rm(target, { recursive: true, force: true }).catch(() => undefined)
}

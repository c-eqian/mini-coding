import { createHash } from 'node:crypto'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { app } from 'electron'

/** 单份预览文档的上限；再大就不像"看一眼效果"了 */
const MAX_HTML_BYTES = 2 * 1024 * 1024
/** 每个会话保留多少份；超出按修改时间丢最早的 */
const MAX_DOCS_PER_SESSION = 20

/** 预览产物统一放在数据目录下，与项目目录彻底分开 */
function previewsRoot(): string {
  return join(app.getPath('userData'), 'previews')
}

/**
 * 会话 id 来自 randomUUID，本身不会越界；
 * 但目录要参与路径拼接，这里再挡一道，避免被构造过的 id 写到预览根目录之外。
 */
function safeSessionDir(sessionId: string): string | null {
  const root = resolve(previewsRoot())
  const target = resolve(root, sessionId)
  const rest = relative(root, target)

  if (!rest || rest.startsWith('..') || isAbsolute(rest)) return null
  return target
}

/** 文件名只保留可读字符，其余换成连字符 */
function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[^\w\u4e00-\u9fa5.-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')

  if (!cleaned) return 'preview.html'
  return /\.html?$/i.test(cleaned) ? cleaned : `${cleaned}.html`
}

/**
 * 把一段 HTML 存进预览缓存，返回它的绝对路径。
 * 目录名取内容哈希：同一段内容重复预览不会堆文件，
 * 外面再包一层是为了文件名仍是可读的（预览区标题取的是文件名）。
 */
export async function savePreviewDoc(
  sessionId: string,
  name: string,
  html: string
): Promise<string> {
  if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new Error(`预览内容超过 ${Math.round(MAX_HTML_BYTES / 1024 / 1024)}MB 上限`)
  }

  const directory = safeSessionDir(sessionId)
  if (!directory) throw new Error('会话标识不合法，无法预览')

  const token = createHash('sha256').update(html).digest('hex').slice(0, 16)
  const target = join(directory, token, safeFileName(name))

  await mkdir(join(directory, token), { recursive: true })
  await writeFile(target, html, 'utf8')

  await pruneSessionDocs(directory)

  return target
}

/** 单会话内只保留最近的若干份，避免一个长会话把磁盘占满 */
async function pruneSessionDocs(directory: string): Promise<void> {
  try {
    const names = await readdir(directory)

    const entries = await Promise.all(
      names.map(async (name) => {
        const info = await stat(join(directory, name)).catch(() => null)
        return info?.isDirectory() ? { name, mtime: info.mtimeMs } : null
      })
    )

    const docs = entries
      .filter((entry): entry is { name: string; mtime: number } => entry !== null)
      .sort((left, right) => right.mtime - left.mtime)

    for (const doc of docs.slice(MAX_DOCS_PER_SESSION)) {
      await rm(join(directory, doc.name), { recursive: true, force: true })
    }
  } catch {
    // 回收是尽力而为，失败不该影响这次预览
  }
}

/**
 * 会话被删除时回收它的预览产物。
 * 目录可能从未创建过，删不掉也不算错。
 */
export async function removePreviewDocsForSession(sessionId: string): Promise<void> {
  const directory = safeSessionDir(sessionId)
  if (!directory) return
  await rm(directory, { recursive: true, force: true }).catch(() => undefined)
}

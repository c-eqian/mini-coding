import { z } from 'zod'

/** 预览内容的归类方式 */
export const previewKindSchema = z.enum(['markdown', 'image', 'html', 'pdf', 'text', 'unsupported'])

export type PreviewKind = z.infer<typeof previewKindSchema>

const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdx'])

/** 用内置浏览器内核渲染的页面，放在自定义协议里加载 */
const HTML_EXTENSIONS = new Set(['html', 'htm', 'xhtml'])

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml'
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'log', 'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'conf', 'env', 'gitignore',
  'csv', 'tsv', 'xml', 'css', 'scss', 'less',
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'svelte',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cs', 'php',
  'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'sql', 'graphql', 'gql',
  'dockerfile', 'makefile'
])

/** 取扩展名；点开头的隐藏文件按整名处理，例如 .env -> env */
export function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path
  const dot = name.lastIndexOf('.')
  if (dot < 0) return name.toLowerCase()
  return name.slice(dot + 1).toLowerCase()
}

export function imageMimeOf(path: string): string | null {
  return IMAGE_TYPES[extensionOf(path)] ?? null
}

/** 预览协议回给浏览器的内容类型 */
export function previewMimeOf(path: string): string {
  const extension = extensionOf(path)
  if (HTML_EXTENSIONS.has(extension)) return 'text/html; charset=utf-8'
  if (extension === 'pdf') return 'application/pdf'
  if (extension === 'svg') return 'image/svg+xml'
  if (extension === 'css') return 'text/css; charset=utf-8'
  if (extension === 'js' || extension === 'mjs') return 'text/javascript; charset=utf-8'
  if (extension === 'json') return 'application/json; charset=utf-8'
  if (IMAGE_TYPES[extension]) return IMAGE_TYPES[extension]
  return 'text/plain; charset=utf-8'
}

export function previewKindOf(path: string): PreviewKind {
  const extension = extensionOf(path)
  if (MARKDOWN_EXTENSIONS.has(extension)) return 'markdown'
  if (extension in IMAGE_TYPES) return 'image'
  if (HTML_EXTENSIONS.has(extension)) return 'html'
  if (extension === 'pdf') return 'pdf'
  if (TEXT_EXTENSIONS.has(extension)) return 'text'
  return 'unsupported'
}

/** 判断一个路径是否值得给「预览」入口 */
export function isPreviewable(path: string): boolean {
  return previewKindOf(path) !== 'unsupported'
}

/**
 * 页面与 PDF 走自定义协议加载。
 * 放在 file:// 之外，才能给预览内容单独的来源，不与应用自身的策略互相牵制。
 */
export const PREVIEW_SCHEME = 'mc-preview'

/** 预览地址的两个部分：base 是允许连带读取的目录，relative 是目标相对它的路径 */
export interface PreviewLocation {
  base: string
  relative: string
}

/**
 * 把绝对路径编码成预览地址。
 * 目录单独成一段，页面里的相对引用（同一目录下的样式、脚本）才能照常解析。
 */
export function buildPreviewUrl(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const base = slash > 0 ? path.slice(0, slash) : path
  const name = slash > 0 ? path.slice(slash + 1) : path

  return `${PREVIEW_SCHEME}://file/${encodeURIComponent(base)}/${encodeURIComponent(name)}`
}

/** 解析预览地址；不是本协议或结构不对时返回 null */
export function parsePreviewUrl(url: string): PreviewLocation | null {
  if (!url.startsWith(`${PREVIEW_SCHEME}://`)) return null

  try {
    const segments = new URL(url).pathname.replace(/^\//, '').split('/')
    if (segments.length < 2) return null

    const decoded = segments.map((segment) => decodeURIComponent(segment))
    const base = decoded[0]
    const relative = decoded.slice(1).join('/')

    return base && relative ? { base, relative } : null
  } catch {
    return null
  }
}

/** 预览请求入参；path 为相对路径时需要 root 指明工作目录 */
export const previewFileInputSchema = z.object({
  path: z.string().min(1),
  root: z.string().optional()
})

export type PreviewFileInput = z.infer<typeof previewFileInputSchema>

/**
 * 直接渲染一段 HTML，不必先写进项目目录。
 * 内容落在数据目录的预览缓存下，跟着会话一起清理。
 */
export const previewHtmlInputSchema = z.object({
  /** 内容归属的会话；没有会话就无处存放，调用方应先确保有会话 */
  sessionId: z.string().min(1),
  /** 展示用文件名，预览区标题取它 */
  name: z.string().min(1).default('预览.html'),
  content: z.string().min(1)
})

export type PreviewHtmlInput = z.infer<typeof previewHtmlInputSchema>

/** 预览文档落盘后的地址；调用方拿它去走普通的文件预览 */
export const previewHtmlResultSchema = z.object({
  path: z.string()
})

export type PreviewHtmlResult = z.infer<typeof previewHtmlResultSchema>

/**
 * 预览结果：文本走 content，图片走 dataUrl，页面与 PDF 走 url，出错时带 error。
 * url 只对本次确认过的路径签发，协议处理器会再校验一次。
 */
export const filePreviewSchema = z.object({
  path: z.string(),
  name: z.string(),
  kind: previewKindSchema,
  content: z.string().nullable(),
  dataUrl: z.string().nullable(),
  url: z.string().nullable(),
  size: z.number(),
  truncated: z.boolean(),
  error: z.string().nullable()
})

export type FilePreview = z.infer<typeof filePreviewSchema>

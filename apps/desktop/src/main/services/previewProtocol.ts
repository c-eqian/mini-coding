import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { protocol } from 'electron'
import {
  parsePreviewUrl,
  PREVIEW_SCHEME,
  previewMimeOf,
  type PreviewLocation
} from '@mini-coding/shared'

/** 允许预览的目录：只有被确认过预览的页面所在目录才会放进来 */
const allowedBases = new Set<string>()

/** 单个文件的大小上限，页面与 PDF 都不该把内存撑爆 */
const MAX_BYTES = 32 * 1024 * 1024

/**
 * 预览内容自己的策略。
 * 页面跑在沙箱与不透明来源里，'self' 匹配不到任何东西，因此按协议来源放行本地资源；
 * 网络则一律不放行，页面拿不到的东西也就发不出去。
 */
const PREVIEW_CSP = [
  "default-src mc-preview: data: blob: 'unsafe-inline' 'unsafe-eval'",
  'img-src mc-preview: data: blob:',
  "style-src mc-preview: 'unsafe-inline'",
  "script-src mc-preview: 'unsafe-inline' 'unsafe-eval'",
  'font-src mc-preview: data:',
  'connect-src mc-preview:',
  'object-src mc-preview:',
  "base-uri 'none'"
].join('; ')

function textResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' }
  })
}

/**
 * 必须在 app ready 之前声明协议特权。
 * standard 让它有正常的来源，secure 让它可以被当作安全上下文。
 */
export function registerPreviewScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PREVIEW_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
    }
  ])
}

/** 记下这个目录可以预览；预览接口在返回地址前调用 */
export function allowPreviewBase(base: string): void {
  allowedBases.add(base)
}

/** 把地址还原成绝对路径，并挡住越过 base 的相对引用 */
function resolveTarget(location: PreviewLocation): string | null {
  const target = resolve(location.base, location.relative)
  const rest = relative(location.base, target)

  if (!rest || rest.startsWith('..') || isAbsolute(rest)) return null
  return target
}

/** 注册预览协议；必须在 app ready 之后调用 */
export function registerPreviewProtocol(): void {
  protocol.handle(PREVIEW_SCHEME, async (request) => {
    const location = parsePreviewUrl(request.url)
    if (!location) return textResponse('无法解析预览地址', 400)

    if (!allowedBases.has(location.base)) {
      return textResponse('这个位置没有被授权预览', 403)
    }

    const target = resolveTarget(location)
    if (!target) return textResponse('不允许访问该路径', 403)

    try {
      const info = await stat(target)
      if (!info.isFile()) return textResponse('不是一个文件', 400)
      if (info.size > MAX_BYTES) return textResponse('文件过大，暂不预览', 413)

      const content = await readFile(target)

      return new Response(content, {
        status: 200,
        headers: {
          'content-type': previewMimeOf(target),
          'content-security-policy': PREVIEW_CSP,
          'cache-control': 'no-cache'
        }
      })
    } catch {
      return textResponse('文件不存在或无法读取', 404)
    }
  })
}

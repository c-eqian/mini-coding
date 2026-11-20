import { z } from 'zod'
import { defineTool } from '../types'
import { WEB_TOOL_NAMES } from '../web'

/** 抓回来的正文最多给模型这么多字符，超出的部分截断并说明 */
const MAX_FETCH_CHARS = 20_000
const DEFAULT_SEARCH_LIMIT = 5

const NO_SEARCH = '联网检索没有配置：请在设置里填写检索服务地址。'

/** 去掉脚本样式与标签，把 HTML 变成可读文本 */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
}

/** 从 HTML 里取一个像样的标题 */
function titleOf(html: string): string | null {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  return match ? htmlToText(match[1]).slice(0, 200) : null
}

export const webSearchTool = defineTool({
  name: 'web_search',
  description: '联网检索，返回若干条结果的标题、链接与摘要；需要看正文再用 web_fetch 打开其中一条。',
  risk: 'read',
  capability: 'web',
  parameters: z.object({
    query: z.string().describe('检索词'),
    limit: z.number().int().positive().max(20).optional().describe('返回条数，默认 5')
  }),
  summarize: (args) => `联网检索「${args.query}」`,
  async execute(args, context) {
    if (!context.web) return NO_SEARCH

    try {
      const hits = await context.web.search(args.query, args.limit ?? DEFAULT_SEARCH_LIMIT)
      if (hits.length === 0) return `没有检索到与「${args.query}」相关的结果。`

      return hits
        .map((hit, index) => `${index + 1}. ${hit.title}\n${hit.url}\n${hit.snippet}`)
        .join('\n\n')
    } catch (error) {
      return `检索失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const webFetchTool = defineTool({
  name: 'web_fetch',
  description: '打开一个网页并取出可读正文，用于核对检索结果里的具体内容。',
  risk: 'read',
  capability: 'web',
  parameters: z.object({
    url: z.string().describe('要打开的完整网址')
  }),
  summarize: (args) => `打开网页 ${args.url}`,
  async execute(args, context) {
    let target: URL
    try {
      target = new URL(args.url)
    } catch {
      return `网址不合法：${args.url}`
    }

    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return `只支持 http/https，收到的是 ${target.protocol}`
    }

    try {
      const response = await fetch(target, {
        signal: context.signal,
        headers: { 'user-agent': 'mini-coding/1.0 (+web_fetch)' }
      })

      if (!response.ok) return `打开失败：HTTP ${response.status}`

      const body = await response.text()
      const title = titleOf(body)
      const text = htmlToText(body)

      if (!text) return `这个地址没有取出可读正文：${target.href}`

      const clipped = text.length > MAX_FETCH_CHARS
      const shown = clipped ? text.slice(0, MAX_FETCH_CHARS) : text

      return [
        `${title ? `${title}\n` : ''}${target.href}`,
        shown,
        clipped ? `\n（正文过长，只取了前 ${MAX_FETCH_CHARS} 个字符）` : ''
      ]
        .filter(Boolean)
        .join('\n\n')
    } catch (error) {
      return `打开失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const WEB_TOOLS = [webSearchTool, webFetchTool]
export { WEB_TOOL_NAMES }

import { useRef, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { Eye } from 'lucide-react'
import { ATTACHMENT_PREFIX } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { CopyButton } from '@renderer/components/ui/CopyButton'
import { useChatStore } from '@renderer/stores/chat'
import { usePreviewStore } from '@renderer/stores/preview'
import { AttachmentImage } from './AttachmentImage'

/** 能从代码块直接渲染成页面的语言 */
const HTML_LANGUAGES = new Set(['html', 'htm', 'xhtml'])

/** 从 rehype 处理过的 children 里翻出 <code> 的 className */
function languageOf(children: ReactNode): string | null {
  let found: string | null = null

  const visit = (node: ReactNode): void => {
    if (found || node === null || node === undefined) return
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    if (typeof node !== 'object' || !('props' in node)) return

    const element = node as { props?: { className?: unknown; children?: ReactNode } }
    const className = element.props?.className
    if (typeof className === 'string') {
      const match = /language-([\w-]+)/.exec(className)
      if (match) {
        found = match[1].toLowerCase()
        return
      }
    }

    visit(element.props?.children)
  }

  visit(children)
  return found
}

/** 代码块：右上角悬浮复制；HTML 代码块多一个「预览」 */
function CodeBlock({
  node: _node,
  children,
  ...props
}: ComponentPropsWithoutRef<'pre'> & { node?: unknown; children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const sessionId = useChatStore((state) => state.sessionId)
  const openPreview = usePreviewStore((state) => state.open)

  const language = languageOf(children)
  const canPreview = language !== null && HTML_LANGUAGES.has(language) && sessionId !== null

  function previewHtml(): void {
    const content = ref.current?.textContent ?? ''
    if (!content || !sessionId) return

    // 落进数据目录的预览缓存，不碰项目目录；再把路径交给预览区
    void window.api.file
      .previewHtml({ sessionId, name: '预览.html', content })
      .then(({ path }) => openPreview(path, null))
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error)
        useChatStore.setState({ notice: `无法预览：${reason}` })
      })
  }

  return (
    <div className="group/code relative">
      <pre ref={ref} {...props}>
        {children}
      </pre>

      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/code:opacity-100 focus-within:opacity-100">
        {canPreview && (
          <button
            type="button"
            aria-label="预览这段 HTML"
            title="预览这段 HTML"
            onClick={previewHtml}
            className="flex items-center gap-1 rounded-md border border-border bg-overlay px-1.5 py-0.5 text-meta text-fg-muted transition-colors hover:text-fg"
          >
            <Eye size={11} />
            预览
          </button>
        )}

        <CopyButton label="复制代码" text={() => ref.current?.innerText ?? ''} />
      </div>
    </div>
  )
}

interface MarkdownProps {
  content: string
  /** compact 用于方案卡的小字排版 */
  compact?: boolean
  /** 是否允许 HTML 代码块直接预览；在预览区里渲染 markdown 时关掉，免得把自己顶掉 */
  allowHtmlPreview?: boolean
  /** 用户消息气泡：底色是主色，链接与行内代码要换成反色才看得清 */
  inBubble?: boolean
}

/** 消息正文的 Markdown 渲染，关闭原始 HTML 以避免注入 */
export function Markdown({
  content,
  compact = false,
  allowHtmlPreview = true,
  inBubble = false
}: MarkdownProps) {
  return (
    <div
      className={cn(
        'markdown-body',
        compact && 'markdown-compact',
        inBubble && 'markdown-in-bubble'
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          // 链接交给系统浏览器打开，不在应用内跳转
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          // 附件图片是相对引用，交给主进程读成数据地址再显示
          img: ({ node: _node, src, alt }) =>
            typeof src === 'string' && src.startsWith(ATTACHMENT_PREFIX) ? (
              <AttachmentImage reference={src} alt={alt ?? ''} />
            ) : (
              <img src={src} alt={alt ?? ''} />
            ),
          pre: allowHtmlPreview
            ? CodeBlock
            : ({ node: _node, ...props }: ComponentPropsWithoutRef<'pre'> & { node?: unknown }) => (
                <pre {...props} />
              )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

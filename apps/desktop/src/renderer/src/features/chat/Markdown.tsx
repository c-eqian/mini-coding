import { useRef, type ComponentPropsWithoutRef } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { CopyButton } from '@renderer/components/ui/CopyButton'

/** 代码块：右上角悬浮复制，文本在点击时从 DOM 读取 */
function CodeBlock({ node: _node, ...props }: ComponentPropsWithoutRef<'pre'> & { node?: unknown }) {
  const ref = useRef<HTMLPreElement>(null)

  return (
    <div className="group/code relative">
      <pre ref={ref} {...props} />

      <CopyButton
        label="复制代码"
        text={() => ref.current?.innerText ?? ''}
        className="absolute right-2 top-2 opacity-0 transition-opacity group-hover/code:opacity-100 focus:opacity-100"
      />
    </div>
  )
}

/** 消息正文的 Markdown 渲染，关闭原始 HTML 以避免注入；compact 用于方案卡的小字排版 */
export function Markdown({ content, compact = false }: { content: string; compact?: boolean }) {
  return (
    <div className={compact ? 'markdown-body markdown-compact' : 'markdown-body'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          // 链接交给系统浏览器打开，不在应用内跳转
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          pre: CodeBlock
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

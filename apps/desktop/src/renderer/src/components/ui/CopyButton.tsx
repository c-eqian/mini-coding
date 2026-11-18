import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { cn } from '@renderer/lib/cn'

interface CopyButtonProps {
  /** 点击时才取文本：代码块直接从 DOM 读，避免解析高亮后的节点树 */
  text: () => string
  /** 复制成功后的提示文字，默认「已复制」 */
  copiedLabel?: string
  label?: string
  className?: string
}

/** 复制按钮：复制走主进程剪贴板，成功后在原地给出短暂反馈 */
export function CopyButton({ text, label = '复制', copiedLabel = '已复制', className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)

  function copy(): void {
    const content = text()
    if (!content) return

    window.api.clipboard.write(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={copy}
      className={cn(
        'flex items-center gap-1 rounded-md border border-border bg-overlay px-1.5 py-0.5 text-[11px] text-fg-muted transition-colors hover:text-fg',
        className
      )}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
      {copied ? copiedLabel : label}
    </button>
  )
}

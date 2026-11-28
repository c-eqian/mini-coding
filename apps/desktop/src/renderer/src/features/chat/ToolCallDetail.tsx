import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { buildToolDetail, formatToolArgs, type DiffRow } from './toolArgs'

interface ToolCallDetailProps {
  name: string
  args: string
  output: string
}

const DIFF_STYLES: Record<DiffRow['kind'], string> = {
  add: 'bg-emerald-500/10 text-emerald-300',
  remove: 'bg-red-500/10 text-red-300',
  context: 'text-fg-muted'
}

/** 增删行：左符号、右内容，和右侧 Git 面板的观感保持一致 */
function DiffLines({ rows }: { rows: DiffRow[] }) {
  if (rows.length === 0) {
    return <p className="px-2 py-1.5 text-[11px] text-fg-muted">这次替换没有产生差异</p>
  }

  return (
    <div className="max-h-40 overflow-auto rounded bg-overlay py-1 font-mono text-[11px] leading-relaxed">
      {rows.map((row, index) => (
        <div key={index} className={cn('flex gap-2 px-2', DIFF_STYLES[row.kind])}>
          <span className="shrink-0 select-none opacity-60">
            {row.kind === 'add' ? '+' : row.kind === 'remove' ? '-' : ' '}
          </span>
          <span className="min-w-0 whitespace-pre-wrap break-all">{row.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

/** 写入的正文：带行号，超出预览长度的部分只报总数 */
function ContentLines({ lines, total }: { lines: string[]; total: number }) {
  return (
    <>
      <div className="max-h-40 overflow-auto rounded bg-overlay py-1 font-mono text-[11px] leading-relaxed text-fg-muted">
        {lines.map((line, index) => (
          <div key={index} className="flex gap-2 px-2">
            <span className="w-7 shrink-0 select-none text-right text-[10px] text-fg-muted/40">
              {index + 1}
            </span>
            <span className="min-w-0 whitespace-pre-wrap break-all">{line || ' '}</span>
          </div>
        ))}
      </div>
      {total > lines.length && (
        <p className="px-2 pt-1 text-[11px] text-fg-muted">
          仅显示前 {lines.length} 行 · 共 {total} 行
        </p>
      )}
    </>
  )
}

/**
 * 一次调用展开后的正文。
 * 第一档是「做了什么」（折叠行），这里是第二档「具体怎么做的」：
 * 改文件看增删、写文件看正文、跑命令看命令本身，其余看结果。
 * 想看模型给的原始参数再点开底部的「原始数据」，那是第三档。
 */
export function ToolCallDetail({ name, args, output }: ToolCallDetailProps) {
  const [raw, setRaw] = useState(false)
  const detail = buildToolDetail(name, args, output)

  return (
    <div className="space-y-1.5">
      {detail.command && (
        <div className="rounded bg-overlay px-2 py-1.5 font-mono text-[11px] leading-relaxed text-fg-muted">
          <span className="text-fg-muted/60">$ </span>
          <span className="break-all text-fg">{detail.command.command}</span>
          {detail.command.cwd && (
            <p className="mt-0.5 break-all text-[10px] text-fg-muted/60">
              在 {detail.command.cwd}
            </p>
          )}
        </div>
      )}

      {detail.diff && <DiffLines rows={detail.diff} />}

      {detail.content && <ContentLines lines={detail.content.lines} total={detail.content.total} />}

      {detail.output && (
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-overlay px-2 py-1.5 text-[11px] leading-relaxed text-fg-muted">
          {detail.output}
        </pre>
      )}

      <div>
        <button
          type="button"
          aria-expanded={raw}
          onClick={() => setRaw((value) => !value)}
          className="flex items-center gap-1 text-[11px] text-fg-muted transition-colors hover:text-fg"
        >
          <ChevronRight
            size={10}
            className={cn('shrink-0 transition-transform', raw && 'rotate-90')}
          />
          原始数据
        </button>

        {raw && (
          <div className="mt-1 space-y-1.5">
            <p className="font-mono text-[11px] text-fg-muted">{name}</p>
            <pre className="max-h-40 overflow-auto rounded bg-overlay px-2 py-1.5 text-[11px] leading-relaxed text-fg-muted">
              {formatToolArgs(args)}
            </pre>
            {output && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-overlay px-2 py-1.5 text-[11px] leading-relaxed text-fg-muted">
                {output}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

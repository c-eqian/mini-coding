import { useMemo } from 'react'
import hljs from 'highlight.js/lib/common'
import type { GitDiff } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'

/** 超过这个行数就不再做语法高亮，避免大改动把界面拖住 */
const MAX_HIGHLIGHT_LINES = 800

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  css: 'css',
  scss: 'scss',
  less: 'less',
  html: 'xml',
  htm: 'xml',
  xml: 'xml',
  svg: 'xml',
  vue: 'xml',
  md: 'markdown',
  markdown: 'markdown',
  py: 'python',
  rb: 'ruby',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  bat: 'dos',
  cmd: 'dos',
  sql: 'sql',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  conf: 'ini',
  lua: 'lua',
  dart: 'dart',
  scala: 'scala',
  pl: 'perl',
  r: 'r',
  dockerfile: 'dockerfile',
  makefile: 'makefile'
}

interface DiffLine {
  kind: 'add' | 'remove' | 'context' | 'hunk' | 'meta'
  oldNumber: number | null
  newNumber: number | null
  content: string
}

function languageOf(path: string): string | null {
  const name = path.split(/[\\/]/).pop() ?? path
  const dot = name.lastIndexOf('.')
  const extension = (dot < 0 ? name : name.slice(dot + 1)).toLowerCase()
  const language = LANGUAGE_BY_EXTENSION[extension]

  return language && hljs.getLanguage(language) ? language : null
}

/** 把统一 diff 拆成可着色的行；新文件按全新增处理 */
function parseDiff(text: string, asNewFile: boolean): DiffLine[] {
  const raw = text.endsWith('\n') ? text.slice(0, -1) : text
  if (!raw) return []

  const lines: DiffLine[] = []
  let oldNumber = 0
  let newNumber = 0

  for (const line of raw.split('\n')) {
    if (asNewFile) {
      newNumber += 1
      lines.push({ kind: 'add', oldNumber: null, newNumber, content: line })
      continue
    }

    if (line.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
      // 头里的数字是这一段的起始行，先退一格，后面统一先加再用
      if (match) {
        oldNumber = Number(match[1]) - 1
        newNumber = Number(match[2]) - 1
      }
      lines.push({ kind: 'hunk', oldNumber: null, newNumber: null, content: line })
      continue
    }

    // 文件头与模式变更这类信息单独弱化显示
    if (
      /^(diff |index |--- |\+\+\+ |new file|deleted file|old mode|new mode|similarity index|rename |copy |\\ No newline)/.test(
        line
      )
    ) {
      lines.push({ kind: 'meta', oldNumber: null, newNumber: null, content: line })
      continue
    }

    if (line.startsWith('+')) {
      newNumber += 1
      lines.push({ kind: 'add', oldNumber: null, newNumber, content: line.slice(1) })
      continue
    }

    if (line.startsWith('-')) {
      oldNumber += 1
      lines.push({ kind: 'remove', oldNumber, newNumber: null, content: line.slice(1) })
      continue
    }

    oldNumber += 1
    newNumber += 1
    lines.push({
      kind: 'context',
      oldNumber,
      newNumber,
      content: line.startsWith(' ') ? line.slice(1) : line
    })
  }

  return lines
}

const ROW_STYLES: Record<DiffLine['kind'], string> = {
  add: 'bg-emerald-500/10 text-emerald-200',
  remove: 'bg-red-500/10 text-red-200',
  context: 'text-fg-muted',
  hunk: 'bg-primary/10 text-primary',
  meta: 'text-fg-muted/60'
}

/** 差异视图：左侧行号，右侧内容，按增删着色并用 highlight.js 高亮代码 */
export function DiffView({ diff }: { diff: GitDiff }) {
  const lines = useMemo(() => parseDiff(diff.text, diff.kind === 'file'), [diff.text, diff.kind])
  const language = useMemo(() => languageOf(diff.path), [diff.path])
  const highlight = language !== null && lines.length <= MAX_HIGHLIGHT_LINES

  if (diff.error) {
    return <p className="px-3 py-4 text-body-sm leading-relaxed text-red-400">{diff.error}</p>
  }

  if (lines.length === 0) {
    return <p className="px-3 py-4 text-body-sm leading-relaxed text-fg-muted">{diff.note ?? '没有可展示的差异'}</p>
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      {diff.note && (
        <p className="sticky top-0 z-10 border-b border-border bg-surface-raised px-3 py-1 text-meta text-fg-muted">
          {diff.note}
        </p>
      )}

      <div className="min-w-max font-mono text-meta leading-[1.7]">
        {lines.map((line, index) => (
          <div key={index} className={cn('flex', ROW_STYLES[line.kind])}>
            <span className="w-9 shrink-0 select-none pr-1 text-right text-meta text-fg-muted/40">
              {line.oldNumber ?? ''}
            </span>
            <span className="w-9 shrink-0 select-none pr-2 text-right text-meta text-fg-muted/40">
              {line.newNumber ?? ''}
            </span>
            <span className="whitespace-pre pr-4">
              {highlight && line.kind !== 'hunk' && line.kind !== 'meta' ? (
                // highlight.js 会把内容转义后再插入标签，这里不会引入 HTML 注入
                <span
                  dangerouslySetInnerHTML={{
                    __html: hljs.highlight(line.content || ' ', {
                      language: language ?? 'plaintext',
                      ignoreIllegals: true
                    }).value
                  }}
                />
              ) : (
                line.content || ' '
              )}
            </span>
          </div>
        ))}
      </div>

      {diff.truncated && (
        <p className="px-3 py-2 text-meta text-amber-400">差异过长，仅展示开头部分</p>
      )}
    </div>
  )
}

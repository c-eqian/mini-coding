import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { AlertCircle, Code, FileQuestion, ImageOff, Loader2, X } from 'lucide-react'
import type { FilePreview, GitDiff } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { describeError } from '@renderer/lib/errors'
import { DiffView } from '@renderer/features/git/DiffView'
import { usePreviewStore } from '@renderer/stores/preview'
import { Markdown } from '@renderer/features/chat/Markdown'

type PanelState =
  | { status: 'loading' }
  | { status: 'done'; preview: FilePreview }
  | { status: 'diff'; diff: GitDiff }
  | { status: 'failed'; reason: string }

/** 取路径里的文件名 */
function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/** 右侧预览区：由对话里的「预览」按钮唤起，左边缘可拖拽调整宽度 */
export function PreviewPanel() {
  const path = usePreviewStore((state) => state.path)
  const root = usePreviewStore((state) => state.root)
  const kind = usePreviewStore((state) => state.kind)
  const width = usePreviewStore((state) => state.width)
  const requestId = usePreviewStore((state) => state.requestId)
  const setWidth = usePreviewStore((state) => state.setWidth)
  const close = usePreviewStore((state) => state.close)

  const [state, setState] = useState<PanelState>({ status: 'loading' })
  const [dragging, setDragging] = useState(false)
  /** 只看源码；换文件时回到渲染视图 */
  const [showSource, setShowSource] = useState(false)

  useEffect(() => {
    setShowSource(false)
  }, [path, requestId])

  useEffect(() => {
    if (!path) return

    let alive = true
    setState({ status: 'loading' })

    if (kind === 'diff') {
      if (!root) {
        setState({ status: 'failed', reason: '没有可用的项目目录' })
        return
      }

      void window.api.git
        .diff({ projectPath: root, path, staged: false, mode: 'head', sourceRoot: root })
        .then((diff) => {
          if (alive) setState({ status: 'diff', diff })
        })
        .catch((error: unknown) => {
          if (alive) setState({ status: 'failed', reason: describeError(error) })
        })

      return () => {
        alive = false
      }
    }

    void window.api.file
      .preview(root ? { path, root } : { path })
      .then((preview) => {
        if (alive) setState({ status: 'done', preview })
      })
      .catch((error: unknown) => {
        if (alive) setState({ status: 'failed', reason: describeError(error) })
      })

    return () => {
      alive = false
    }
    // requestId 让「同一个文件再次点预览」也能重新读盘
  }, [path, root, kind, requestId])

  /**
   * 拖左边缘：往左拖变宽。
   * 预览区里可能是 iframe（HTML / PDF），指针一旦进入它，move/up 事件就被它接走，
   * 父窗口收不到 up 就会一直停留在拖拽状态。所以这里做两件事：
   * 捕获指针让事件始终回到分隔条上，同时铺一层遮罩，让 iframe 根本收不到指针。
   */
  function handleResizeStart(event: React.PointerEvent<HTMLDivElement>): void {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width
    const handle = event.currentTarget
    const pointerId = event.pointerId

    handle.setPointerCapture(pointerId)
    setDragging(true)

    function onMove(moveEvent: PointerEvent): void {
      setWidth(startWidth - (moveEvent.clientX - startX))
    }

    function stop(): void {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    // 指针被系统中断、或窗口失焦时同样要收尾，否则会卡在拖拽中
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)
  }

  const preview = state.status === 'done' ? state.preview : null
  const diff = state.status === 'diff' ? state.diff : null
  const name = preview?.name ?? (path ? fileNameOf(path) : '预览')
  const fullPath = preview?.path ?? path

  // 有源码可看的类型才给切换：HTML 能渲染也能看源码，markdown / text 本身就是源码
  const canToggleSource = preview !== null && preview.content !== null

  return (
    <motion.aside
      role="complementary"
      aria-label="预览"
      initial={{ width: 0, opacity: 0 }}
      animate={{ width, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ duration: dragging ? 0 : 0.18, ease: 'easeOut' }}
      className="relative flex shrink-0 flex-col overflow-hidden border-l border-border bg-surface-raised"
    >
      {/* 宽度在动画结束后才由内层固定，拖拽时不会被裁切 */}
      <div className="flex h-full min-h-0 flex-col" style={{ width }}>
        {/*
          拖拽期间盖住整个窗口：指针落在 iframe 上时，move/up 会被 iframe 自己的文档接走，
          遮罩让指针始终留在本窗口，配合指针捕获就不会丢掉 pointerup。
          挂到 body 上，避免被这层 overflow-hidden 或动画产生的 containing block 裁掉。
        */}
        {dragging &&
          createPortal(
            <div aria-hidden="true" className="fixed inset-0 z-30 cursor-col-resize" />,
            document.body
          )}

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整预览宽度"
          onPointerDown={handleResizeStart}
          className={cn(
            'absolute left-0 top-0 z-10 h-full w-1.5 cursor-col-resize transition-colors',
            dragging ? 'bg-primary/60' : 'hover:bg-primary/40'
          )}
        />

        <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <div className="min-w-0">
            <p className="truncate text-body-sm font-medium">
              {name}
              {kind === 'diff' && <span className="ml-1.5 text-meta text-fg-muted">· 差异</span>}
            </p>
            {fullPath && (
              <p className="truncate text-meta text-fg-muted" title={fullPath}>
                {fullPath}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {canToggleSource && (
              <button
                type="button"
                aria-pressed={showSource}
                aria-label={showSource ? '查看渲染效果' : '查看源码'}
                title={showSource ? '查看渲染效果' : '查看源码'}
                onClick={() => setShowSource((value) => !value)}
                className={cn(
                  'grid h-6 w-6 place-items-center rounded-md transition-colors',
                  showSource
                    ? 'bg-surface-hover text-fg'
                    : 'text-fg-muted hover:bg-surface-hover hover:text-fg'
                )}
              >
                <Code size={14} />
              </button>
            )}

            <button
              type="button"
              aria-label="关闭预览"
              title="关闭预览"
              onClick={close}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              <X size={14} />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto">
          {state.status === 'loading' && (
            <div className="flex h-full items-center justify-center gap-2 text-body-sm text-fg-muted">
              <Loader2 size={14} className="animate-spin" />
              正在读取…
            </div>
          )}

          {state.status === 'failed' && (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <FileQuestion size={18} className="text-fg-muted" />
              <p className="text-body">无法预览</p>
              <p className="text-body-sm text-fg-muted">{state.reason}</p>
            </div>
          )}

          {preview && <PreviewBody preview={preview} showSource={showSource} />}
          {diff && <DiffView diff={diff} />}
        </div>
      </div>
    </motion.aside>
  )
}

function PreviewBody({ preview, showSource }: { preview: FilePreview; showSource: boolean }) {
  if (preview.error) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
        {preview.kind === 'image' ? (
          <ImageOff size={18} className="text-fg-muted" />
        ) : (
          <FileQuestion size={18} className="text-fg-muted" />
        )}
        <p className="text-body">无法预览</p>
        <p className="text-body-sm text-fg-muted">{preview.error}</p>
      </div>
    )
  }

  // 强制看源码时所有可读类型都走同一份正文视图
  if (showSource && preview.content !== null) {
    return <SourceBody preview={preview} />
  }

  // 页面与 PDF 走自定义协议加载：页面给脚本能力但不给 same-origin，
  // 因此它能正常渲染，却拿不到应用自己的接口
  if ((preview.kind === 'html' || preview.kind === 'pdf') && preview.url) {
    return (
      <iframe
        key={preview.url}
        title={preview.name}
        src={preview.url}
        sandbox={preview.kind === 'html' ? 'allow-scripts' : undefined}
        className="h-full w-full border-0 bg-white"
      />
    )
  }

  if (preview.kind === 'image' && preview.dataUrl) {
    return (
      <div className="flex items-center justify-center p-4">
        <img src={preview.dataUrl} alt={preview.name} className="max-w-full rounded" />
      </div>
    )
  }

  if (preview.kind === 'markdown' && preview.content !== null) {
    return (
      <div className="p-4">
        {/* 这里已经在预览区里，再点代码块预览会把自己顶掉 */}
        <Markdown content={preview.content} allowHtmlPreview={false} />
        {preview.truncated && <TruncatedNote />}
      </div>
    )
  }

  return <SourceBody preview={preview} />
}

/** 源码视图：等宽 + 保留换行，HTML 源码与纯文本都走这里 */
function SourceBody({ preview }: { preview: FilePreview }) {
  return (
    <div className="p-3">
      <pre className="whitespace-pre-wrap break-words font-mono text-meta leading-relaxed text-fg">
        {preview.content}
      </pre>
      {preview.truncated && <TruncatedNote />}
    </div>
  )
}

/** 大文件只展示开头部分时的提示 */
function TruncatedNote() {
  return (
    <p className="mt-3 flex items-center gap-1.5 text-meta text-amber-400">
      <AlertCircle size={12} />
      文件较大，仅展示开头部分
    </p>
  )
}

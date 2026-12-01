import { create } from 'zustand'

const MIN_WIDTH = 320
/** 给对话区留出的最小宽度 */
const MIN_CHAT_WIDTH = 420
const DEFAULT_WIDTH = 460

interface PreviewState {
  /** 右侧面板展示什么：文件内容，还是文件差异 */
  kind: 'file' | 'diff'
  /** 当前要预览的文件，工具调用给出的可能相对工作目录 */
  path: string | null
  /** 工作目录，用于补全相对路径 */
  root: string | null
  /**
   * 每次打开都换一个值。
   * 同一个文件改完后再次点预览时，path 没变，靠它触发重新读盘。
   */
  requestId: number
  width: number
  /** 打开文件内容预览 */
  open: (path: string, root: string | null) => void
  /** 打开文件差异 */
  openDiff: (path: string, root: string | null) => void
  close: () => void
  setWidth: (width: number) => void
}

/** 预览区状态：内容由对话里的「预览」按钮触发，面板可以拖拽调宽 */
export const usePreviewStore = create<PreviewState>((set) => ({
  kind: 'file',
  path: null,
  root: null,
  requestId: 0,
  width: DEFAULT_WIDTH,

  open: (path, root) =>
    set((state) => ({ kind: 'file', path, root, requestId: state.requestId + 1 })),
  openDiff: (path, root) =>
    set((state) => ({ kind: 'diff', path, root, requestId: state.requestId + 1 })),
  close: () => set({ path: null }),

  setWidth: (width) => {
    const max = Math.max(MIN_WIDTH, window.innerWidth - MIN_CHAT_WIDTH)
    set({ width: Math.min(Math.max(width, MIN_WIDTH), max) })
  }
}))

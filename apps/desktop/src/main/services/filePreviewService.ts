import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, resolve } from 'node:path'
import {
  buildPreviewUrl,
  imageMimeOf,
  previewKindOf,
  type FilePreview,
  type PreviewKind
} from '@mini-coding/shared'
import { allowPreviewBase } from './previewProtocol'

/** 文本预览的上限；超出部分截断，避免把整个大文件塞进渲染进程 */
const MAX_TEXT_BYTES = 256 * 1024
/** 图片直接转成 data URL，太大会明显拖慢界面 */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024

function failure(path: string, kind: PreviewKind, message: string): FilePreview {
  return {
    path,
    name: basename(path),
    kind,
    content: null,
    dataUrl: null,
    url: null,
    size: 0,
    truncated: false,
    error: message
  }
}

/**
 * 读一个文件并归类成可展示的形态。
 * 只做展示所需的最小处理：图片转 data URL，文本按需截断，其余归为不支持。
 */
export async function buildFilePreview(input: {
  path: string
  root?: string
}): Promise<FilePreview> {
  const kind = previewKindOf(input.path)

  // 工具调用里的路径一般是相对工作目录的，这里补全成绝对路径
  const target = isAbsolute(input.path)
    ? input.path
    : input.root
      ? resolve(input.root, input.path)
      : null

  if (!target) {
    return failure(input.path, kind, '无法定位文件：请先选择一个项目')
  }

  if (kind === 'unsupported') {
    return failure(target, kind, '该文件类型暂不支持预览')
  }

  let size = 0
  try {
    const info = await stat(target)
    if (info.isDirectory()) return failure(target, kind, '这是一个目录')
    size = info.size
  } catch {
    return failure(target, kind, '文件不存在或无法读取')
  }

  try {
    if (kind === 'html' || kind === 'pdf') {
      // 页面与 PDF 交给渲染进程用自定义协议加载；先把这个目录标记为可预览
      allowPreviewBase(dirname(target))

      // HTML 额外给出源码，界面可以在渲染与源码之间切换。PDF 是二进制，没有源码可看。
      let content: string | null = null
      let truncated = false
      if (kind === 'html') {
        const raw = await readFile(target)
        truncated = raw.length > MAX_TEXT_BYTES
        content = (truncated ? raw.subarray(0, MAX_TEXT_BYTES) : raw).toString('utf8')
      }

      return {
        path: target,
        name: basename(target),
        kind,
        content,
        dataUrl: null,
        url: buildPreviewUrl(target),
        size,
        truncated,
        error: null
      }
    }

    if (kind === 'image') {
      if (size > MAX_IMAGE_BYTES) {
        return failure(target, kind, `图片过大（${Math.round(size / 1024 / 1024)} MB），暂不预览`)
      }

      const binary = await readFile(target)
      const mime = imageMimeOf(target) ?? 'application/octet-stream'

      return {
        path: target,
        name: basename(target),
        kind,
        content: null,
        dataUrl: `data:${mime};base64,${binary.toString('base64')}`,
        url: null,
        size,
        truncated: false,
        error: null
      }
    }

    const raw = await readFile(target)
    if (raw.includes(0)) return failure(target, kind, '二进制文件，暂不支持预览')

    const truncated = raw.length > MAX_TEXT_BYTES
    const text = truncated ? raw.subarray(0, MAX_TEXT_BYTES).toString('utf8') : raw.toString('utf8')

    return {
      path: target,
      name: basename(target),
      kind,
      content: text,
      dataUrl: null,
      url: null,
      size,
      truncated,
      error: null
    }
  } catch (error) {
    return failure(target, kind, error instanceof Error ? error.message : String(error))
  }
}

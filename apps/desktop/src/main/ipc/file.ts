import { dialog } from 'electron'
import { IpcChannels, previewFileInputSchema, previewHtmlInputSchema } from '@mini-coding/shared'
import { buildFilePreview } from '../services/filePreviewService'
import { savePreviewDoc } from '../services/previewDocService'
import { getMainWindow } from '../window'
import { handle } from './handle'

/** 注册文件预览相关的 IPC 处理器 */
export function registerFileIpc(): void {
  handle(IpcChannels.filePreview, (request) => {
    const payload = previewFileInputSchema.parse(request)
    return buildFilePreview({ path: payload.path, root: payload.root })
  })

  // 只回路径：界面拿到后走普通的文件预览，读盘与授权都在那条路径上完成
  handle(IpcChannels.filePreviewHtml, async (request) => {
    const { sessionId, name, content } = previewHtmlInputSchema.parse(request)
    const path = await savePreviewDoc(sessionId, name, content)
    return { path }
  })

  // 附件：只回传选中的路径，内容仍由 read_file 工具按需读取
  handle(IpcChannels.filePick, async () => {
    const parent = getMainWindow()
    const options = { title: '选择文件', properties: ['openFile' as const] }

    const picked = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)

    const [path] = picked.filePaths
    return picked.canceled || !path ? null : { path }
  })
}

import { dialog } from 'electron'
import { IpcChannels, previewFileInputSchema } from '@mini-coding/shared'
import { buildFilePreview } from '../services/filePreviewService'
import { getMainWindow } from '../window'
import { handle } from './handle'

/** 注册文件预览相关的 IPC 处理器 */
export function registerFileIpc(): void {
  handle(IpcChannels.filePreview, (request) => {
    const payload = previewFileInputSchema.parse(request)
    return buildFilePreview({ path: payload.path, root: payload.root })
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

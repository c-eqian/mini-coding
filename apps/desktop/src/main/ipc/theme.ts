import { dialog } from 'electron'
import { idInputSchema, IpcChannels } from '@mini-coding/shared'
import { importTheme, listThemes, removeTheme } from '../services/themeService'
import { handle } from './handle'

/** 注册主题相关的 IPC 处理器 */
export function registerThemeIpc(): void {
  handle(IpcChannels.themeList, () => listThemes())

  handle(IpcChannels.themeImport, async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择主题包',
      filters: [{ name: '主题包', extensions: ['json'] }],
      properties: ['openFile']
    })

    const [file] = picked.filePaths
    if (picked.canceled || !file) return null

    return importTheme(file)
  })

  handle(IpcChannels.themeRemove, (request) => {
    removeTheme(idInputSchema.parse(request).id)
  })
}

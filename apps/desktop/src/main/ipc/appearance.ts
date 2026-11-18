import { dialog } from 'electron'
import { IpcChannels } from '@mini-coding/shared'
import {
  loadAppearance,
  removeBackground,
  saveAppearance,
  storeBackground
} from '../services/appearanceService'
import { handle } from './handle'

/** 注册外观相关的 IPC 处理器 */
export function registerAppearanceIpc(): void {
  handle(IpcChannels.appearanceGet, () => loadAppearance())

  handle(IpcChannels.appearanceSave, (request) => saveAppearance(request))

  handle(IpcChannels.appearanceClearBackground, () => removeBackground())

  handle(IpcChannels.appearancePickBackground, async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择背景图片',
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] }],
      properties: ['openFile']
    })

    const [file] = picked.filePaths
    if (picked.canceled || !file) return { ok: false, asset: null }

    try {
      return { ok: true, asset: await storeBackground(file) }
    } catch (error) {
      // 图片类型或体积不合适属于预期内的情况，交回渲染进程展示
      return { ok: false, asset: null, message: error instanceof Error ? error.message : String(error) }
    }
  })
}

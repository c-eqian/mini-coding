import { IpcChannels, quickSettingsSchema, quickSubmitInputSchema } from '@mini-coding/shared'
import { getQuickState, saveQuickSettings, submitQuickPrompt } from '../services/quickService'
import { hideQuickWindow, showQuickWindow } from '../window'
import { handle } from './handle'

/** 注册快捷弹窗相关的 IPC 处理器 */
export function registerQuickIpc(): void {
  handle(IpcChannels.quickGet, () => getQuickState())

  handle(IpcChannels.quickSave, (request) =>
    saveQuickSettings(quickSettingsSchema.parse(request))
  )

  // 设置页的「试一下」也用这条通道，与快捷键走同一条路径
  handle(IpcChannels.quickShow, () => {
    showQuickWindow()
  })

  handle(IpcChannels.quickSubmit, (request) => {
    submitQuickPrompt(quickSubmitInputSchema.parse(request).prompt)
  })

  handle(IpcChannels.quickHide, () => {
    hideQuickWindow()
  })
}

import { z } from 'zod'

/** 全局快捷键的默认按键；用空格唤出一个迷你输入框 */
export const DEFAULT_QUICK_ACCELERATOR = 'CommandOrControl+Shift+Space'

export const quickSettingsSchema = z.object({
  enabled: z.boolean(),
  /** Electron 的 accelerator 写法，例如 CommandOrControl+Shift+Space */
  accelerator: z.string().min(1).max(64)
})

export type QuickSettings = z.infer<typeof quickSettingsSchema>

/** registered 反映快捷键是否真的占用成功，被别的程序占走时为 false */
export const quickStateSchema = quickSettingsSchema.extend({
  registered: z.boolean(),
  /** 注册失败时的原因 */
  error: z.string().nullable()
})

export type QuickState = z.infer<typeof quickStateSchema>

/** 迷你输入框提交的内容，交给主窗口按当前会话发送 */
export const quickSubmitInputSchema = z.object({
  prompt: z.string().min(1)
})

export type QuickSubmitInput = z.infer<typeof quickSubmitInputSchema>

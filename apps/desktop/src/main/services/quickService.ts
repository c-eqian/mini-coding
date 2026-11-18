import { globalShortcut } from 'electron'
import {
  DEFAULT_QUICK_ACCELERATOR,
  IpcChannels,
  quickSettingsSchema,
  type QuickSettings,
  type QuickState
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { getMainWindow, hideQuickWindow, showQuickWindow } from '../window'

const SETTINGS_KEY = 'quick.settings'

let registeredAccelerator: string | null = null
let registrationError: string | null = null

export function getQuickSettings(): QuickSettings {
  const stored = readPreference<Partial<QuickSettings>>(SETTINGS_KEY)
  const parsed = quickSettingsSchema.safeParse({
    enabled: true,
    accelerator: DEFAULT_QUICK_ACCELERATOR,
    ...stored
  })

  return parsed.success
    ? parsed.data
    : { enabled: true, accelerator: DEFAULT_QUICK_ACCELERATOR }
}

function releaseShortcut(): void {
  if (!registeredAccelerator) return

  globalShortcut.unregister(registeredAccelerator)
  registeredAccelerator = null
}

/** 按设置重新注册快捷键；被别的程序占用时记录原因而不是抛错 */
export function applyQuickShortcut(settings: QuickSettings): QuickState {
  releaseShortcut()
  registrationError = null

  if (settings.enabled) {
    const registered = globalShortcut.register(settings.accelerator, showQuickWindow)

    if (registered) {
      registeredAccelerator = settings.accelerator
    } else {
      registrationError = '这个按键已经被其他程序占用，换一个组合再试'
    }
  }

  return getQuickState()
}

export function getQuickState(): QuickState {
  const settings = getQuickSettings()

  return {
    ...settings,
    registered: registeredAccelerator !== null && globalShortcut.isRegistered(registeredAccelerator),
    error: registrationError
  }
}

export function saveQuickSettings(input: QuickSettings): QuickState {
  const settings = quickSettingsSchema.parse(input)
  writePreference(SETTINGS_KEY, settings)
  return applyQuickShortcut(settings)
}

/**
 * 迷你输入框提交的内容转给主窗口。
 * 生成过程留在主窗口里跑，会话、工具确认、流式输出都还是原来那一套。
 */
export function submitQuickPrompt(prompt: string): void {
  const main = getMainWindow()
  if (!main) return

  if (main.isMinimized()) main.restore()
  main.focus()
  main.webContents.send(IpcChannels.quickSubmit, { prompt })

  hideQuickWindow()
}

/** 退出前释放全局快捷键 */
export function releaseQuickShortcut(): void {
  releaseShortcut()
}

import { useEffect } from 'react'
import { useLayoutStore } from '@renderer/stores/layout'
import { useProjectStore } from '@renderer/stores/project'

export interface ShortcutDefinition {
  keys: string
  label: string
  /** 提示用条目：由各界面自行处理（输入框、弹层），不在这里注册 */
  hintOnly?: boolean
  match?: (event: KeyboardEvent) => boolean
  run?: () => void
}

/** 带 Ctrl / ⌘ 的组合键；shift 决定是否要求 Shift */
function combo(key: string, shift = false) {
  return (event: KeyboardEvent): boolean =>
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.shiftKey === shift &&
    event.key.toLowerCase() === key
}

/**
 * 全局快捷键表。
 * 「关于」页直接渲染这张表，注册与展示共用一份定义，避免说明与实际不符。
 */
export const SHORTCUTS: ShortcutDefinition[] = [
  {
    keys: 'Ctrl / ⌘ + N',
    label: '新建会话',
    match: combo('n'),
    run: () => void useProjectStore.getState().startSession()
  },
  {
    keys: 'Ctrl / ⌘ + ,',
    label: '打开设置',
    match: combo(','),
    run: () => useLayoutStore.getState().toggleSettings()
  },
  {
    keys: 'Ctrl / ⌘ + B',
    label: '开关左侧栏',
    match: combo('b'),
    run: () => useLayoutStore.getState().toggleSidebar()
  },
  {
    keys: 'Ctrl / ⌘ + Shift + G',
    label: '开关改动面板',
    match: combo('g', true),
    run: () => useLayoutStore.getState().toggleChanges()
  },
  {
    keys: 'Ctrl / ⌘ + L',
    label: '聚焦输入框',
    match: combo('l'),
    run: () => window.dispatchEvent(new Event('focus-composer'))
  },
  { keys: 'Ctrl / ⌘ + Shift + Space', label: '唤起快捷弹窗（可在通用里改）', hintOnly: true },
  { keys: 'Enter', label: '发送', hintOnly: true },
  { keys: 'Shift + Enter', label: '换行', hintOnly: true },
  { keys: '↑ / ↓', label: '召回历史输入', hintOnly: true },
  { keys: 'Esc', label: '收起命令面板 / 关闭弹层', hintOnly: true }
]

/** 在应用根部挂一次，统一处理全局快捷键 */
export function useAppShortcuts(): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      for (const shortcut of SHORTCUTS) {
        if (!shortcut.match || !shortcut.run) continue
        if (!shortcut.match(event)) continue

        event.preventDefault()
        shortcut.run()
        return
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}

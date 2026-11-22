import { z } from 'zod'

/**
 * 权限模式：决定哪些工具需要用户确认、要不要先给方案。
 * 每个会话各持一份，生成过程中随时可以切。
 */
export const permissionModeSchema = z.enum(['ask', 'auto-edit', 'plan', 'full'])

export type PermissionMode = z.infer<typeof permissionModeSchema>

export interface PermissionModeInfo {
  id: PermissionMode
  label: string
  description: string
  /** 菜单里的数字快捷键 */
  shortcut: string
}

/** 四种模式的展示文案：底栏菜单与设置项共用一份，避免两处说法不一致 */
export const PERMISSION_MODES: PermissionModeInfo[] = [
  { id: 'ask', label: '请求审批', description: '修改前始终询问', shortcut: '1' },
  {
    id: 'auto-edit',
    label: '自动接受编辑',
    description: '自动接受编辑，执行有风险的命令前询问',
    shortcut: '2'
  },
  { id: 'plan', label: '计划模式', description: '修改前先制定计划', shortcut: '3' },
  { id: 'full', label: '完全访问', description: '无需询问即可编辑和执行命令', shortcut: '4' }
]

export function permissionModeInfo(mode: PermissionMode): PermissionModeInfo {
  return PERMISSION_MODES.find((item) => item.id === mode) ?? PERMISSION_MODES[0]
}

/** 新建会话时使用的默认模式 */
export const permissionSettingSchema = z.object({ defaultMode: permissionModeSchema })

export type PermissionSetting = z.infer<typeof permissionSettingSchema>

export function defaultPermissionSetting(): PermissionSetting {
  return { defaultMode: 'ask' }
}

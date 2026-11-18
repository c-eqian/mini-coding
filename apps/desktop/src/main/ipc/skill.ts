import { dialog } from 'electron'
import {
  IpcChannels,
  setSkillEnabledInputSchema,
  skillIdInputSchema,
  skillListInputSchema
} from '@mini-coding/shared'
import {
  importSkill,
  importSkillZip,
  listSkills,
  removeSkill,
  restoreBuiltinSkills,
  revealSkill,
  setSkillEnabled
} from '../services/skillService'
import { getMainWindow } from '../window'
import { handle } from './handle'

/** 打开文件选择框，返回选中的第一个路径 */
async function pickFile(options: {
  title: string
  filters: { name: string; extensions: string[] }[]
}): Promise<string | null> {
  const parent = getMainWindow()
  const dialogOptions = { ...options, properties: ['openFile' as const] }

  const picked = parent
    ? await dialog.showOpenDialog(parent, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions)

  const [path] = picked.filePaths
  return picked.canceled || !path ? null : path
}

/** 注册技能相关的 IPC 处理器 */
export function registerSkillIpc(): void {
  handle(IpcChannels.skillList, (request) => listSkills(skillListInputSchema.parse(request)))

  handle(IpcChannels.skillImport, async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择技能目录',
      properties: ['openDirectory']
    })

    const [directory] = picked.filePaths
    if (picked.canceled || !directory) return null

    try {
      return { ok: true, skill: await importSkill(directory) }
    } catch (error) {
      // 目录不对属于预期内的情况，交回渲染进程展示
      return {
        ok: false,
        skill: null,
        message: error instanceof Error ? error.message : String(error)
      }
    }
  })

  handle(IpcChannels.skillRemove, (request) => removeSkill(skillIdInputSchema.parse(request)))
  handle(IpcChannels.skillSetEnabled, (request) => {
    setSkillEnabled(setSkillEnabledInputSchema.parse(request))
  })

  handle(IpcChannels.skillReveal, (request) => revealSkill(skillIdInputSchema.parse(request)))

  // 补回被删掉的内置技能；用户改过的不会被动
  handle(IpcChannels.skillRestoreBuiltin, () => restoreBuiltinSkills())

  // 压缩包导入：解到临时目录后再按目录导入，失败原因照常回给界面
  handle(IpcChannels.skillImportZip, async () => {
    const archive = await pickFile({
      title: '选择技能压缩包',
      filters: [{ name: '压缩包', extensions: ['zip'] }]
    })
    if (!archive) return null

    try {
      return { ok: true, skill: await importSkillZip(archive) }
    } catch (error) {
      return {
        ok: false,
        skill: null,
        message: error instanceof Error ? error.message : String(error)
      }
    }
  })
}

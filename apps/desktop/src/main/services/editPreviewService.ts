import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, relative, sep } from 'node:path'
import {
  applyHunks,
  applyTextEdit,
  diffHunks,
  resolveToolPath
} from '@mini-coding/agent-core'
import {
  defaultEditPreviewSetting,
  editPreviewSettingSchema,
  type EditPreview,
  type EditPreviewSetting,
  type ToolCall
} from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'

const SETTINGS_KEY = 'editPreview.settings'
/** 改动行数超过这个量就不做预览：界面看不完，逐块确认也失去意义 */
const MAX_PREVIEW_LINES = 800

export interface EditPreviewPlan {
  /** 目标文件的绝对路径：部分接受时也要先留底 */
  absolutePath: string
  preview: EditPreview
  /**
   * 用户只接受其中几块时由宿主落盘，并返回要回给模型的说明。
   * 工具本身不会再执行，所以这里必须把改动真正写下去。
   */
  applyPartial: (accepted: number[]) => Promise<string>
}

export function getEditPreviewSetting(): EditPreviewSetting {
  const parsed = editPreviewSettingSchema.safeParse(readPreference<unknown>(SETTINGS_KEY))
  return parsed.success ? parsed.data : defaultEditPreviewSetting()
}

export function saveEditPreviewSetting(input: EditPreviewSetting): EditPreviewSetting {
  const setting = editPreviewSettingSchema.parse(input)
  writePreference(SETTINGS_KEY, setting)
  return setting
}

/**
 * 给一次写操作准备 diff 预览。
 * 只认带 path 的 write_file / edit_file；命令类无从预览，返回 null 走原来的确认框。
 */
export async function planEditPreview(
  call: ToolCall,
  workspaceRoot: string | null
): Promise<EditPreviewPlan | null> {
  if (!workspaceRoot) return null

  let args: Record<string, unknown>
  try {
    args = JSON.parse(call.arguments.trim() || '{}') as Record<string, unknown>
  } catch {
    return null
  }

  if (typeof args.path !== 'string' || !args.path) return null

  let target: string
  try {
    target = resolveToolPath(args.path, workspaceRoot)
  } catch {
    return null
  }

  const exists = await stat(target).then(
    () => true,
    () => false
  )

  let before = ''
  let after = ''

  try {
    before = exists ? await readFile(target, 'utf8') : ''

    if (call.name === 'write_file') {
      if (typeof args.content !== 'string') return null
      after = args.content
    } else if (call.name === 'edit_file') {
      if (typeof args.old_string !== 'string' || typeof args.new_string !== 'string') return null
      // 与工具本身共用同一套替换规则，预览里的结果就是真正会写入的结果
      after = applyTextEdit(
        before,
        args.old_string,
        args.new_string,
        args.replace_all === true
      ).updated
    } else {
      return null
    }
  } catch {
    // 替换规则不成立时不做预览，让工具自己报错，比如找不到 old_string 或匹配多处
    return null
  }

  if (before === after) return null

  const hunks = diffHunks(before, after)
  if (hunks.length === 0) return null

  const changed = hunks.reduce(
    (sum, hunk) => sum + hunk.lines.filter((line) => line.kind !== 'context').length,
    0
  )
  if (changed > MAX_PREVIEW_LINES) return null

  const relativePath = relative(workspaceRoot, target).split(sep).join('/')

  return {
    absolutePath: target,

    preview: {
      path: relativePath,
      action: exists ? 'update' : 'create',
      beforeLines: before.split('\n').length,
      afterLines: after.split('\n').length,
      hunks
    },

    async applyPartial(accepted) {
      const updated = applyHunks(before, hunks, accepted)

      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, updated, 'utf8')

      return `用户只接受了这次改动的 ${accepted.length}/${hunks.length} 处，已按选择写入 ${relativePath}。其余部分没有应用，请不要重复提交被拒绝的内容。`
    }
  }
}

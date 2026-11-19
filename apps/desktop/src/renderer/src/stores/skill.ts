import { create } from 'zustand'
import type { SkillImportResult, SkillView } from '@mini-coding/shared'
import { describeError } from '@renderer/lib/errors'

interface SkillState {
  skills: SkillView[]
  loading: boolean
  /** 扫描失败的原因；有值时界面给一行可重试的提示 */
  error: string | null
  /** 本轮已选中、随下一条消息一起发送的技能 */
  selected: string[]
  /** 最近一次扫描用的项目路径，其余操作刷新列表时复用 */
  projectPath: string | null
  load: (projectPath: string | null) => Promise<void>
  toggleSelected: (id: string) => void
  clearSelected: () => void
  importSkill: () => Promise<SkillImportResult | null>
  removeSkill: (id: string) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  reveal: (id: string) => Promise<void>
}

/** 技能状态：列表来自主进程扫描，启用状态与选择都在这里维护 */
export const useSkillStore = create<SkillState>((set, get) => ({
  skills: [],
  loading: false,
  error: null,
  selected: [],
  projectPath: null,

  async load(projectPath) {
    set({ loading: true, projectPath })
    try {
      const skills = await window.api.skill.list({ projectPath })

      // 被停用或已损坏的技能不能继续留在本轮选择里
      const usable = new Set(
        skills.filter((skill) => skill.enabled && !skill.error).map((skill) => skill.id)
      )
      set({ skills, selected: get().selected.filter((id) => usable.has(id)), error: null })
    } catch (error) {
      set({ error: describeError(error) })
    } finally {
      set({ loading: false })
    }
  },

  toggleSelected(id) {
    const { selected } = get()
    set({
      selected: selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id]
    })
  },

  clearSelected: () => set({ selected: [] }),

  async importSkill() {
    const result = await window.api.skill.import()
    if (result?.ok) await get().load(get().projectPath)
    return result
  },

  async removeSkill(id) {
    await window.api.skill.remove({ id, projectPath: get().projectPath })
    await get().load(get().projectPath)
  },

  async setEnabled(id, enabled) {
    await window.api.skill.setEnabled({ id, enabled, projectPath: get().projectPath })
    await get().load(get().projectPath)
  },

  reveal(id) {
    return window.api.skill.reveal({ id, projectPath: get().projectPath })
  }
}))

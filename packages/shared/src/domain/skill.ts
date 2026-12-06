import { z } from 'zod'

/** 技能来源：用户数据目录下的全局技能，或跟随项目走的项目技能 */
export const skillSourceSchema = z.enum(['global', 'project'])

export type SkillSource = z.infer<typeof skillSourceSchema>

/** 技能的展示信息。id 形如 `global:code-review`，同名技能不会互相覆盖 */
export const skillViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  /** frontmatter 里的关键词，用于在 `/` 面板里检索 */
  triggers: z.array(z.string()),
  source: skillSourceSchema,
  /** 技能目录的绝对路径，「打开所在目录」用它 */
  directory: z.string(),
  /** 是否随应用发布的内置技能 */
  builtin: z.boolean(),
  enabled: z.boolean(),
  /** 解析 SKILL.md 失败的原因；有值表示这条技能不可用 */
  error: z.string().nullable(),
  /** 技能的来源标注，例如「Claude Code」；本应用自己的技能为 null */
  origin: z.string().nullable(),
  /** 外部工具目录里的技能只读，不给删除入口 */
  external: z.boolean()
})

export type SkillView = z.infer<typeof skillViewSchema>

/** 技能相关操作的共同入参：项目路径用于扫描项目内的技能 */
export const skillListInputSchema = z.object({
  projectPath: z.string().nullable().optional()
})

export type SkillListInput = z.infer<typeof skillListInputSchema>

export const skillIdInputSchema = skillListInputSchema.extend({
  id: z.string().min(1)
})

export type SkillIdInput = z.infer<typeof skillIdInputSchema>

export const setSkillEnabledInputSchema = skillIdInputSchema.extend({
  enabled: z.boolean()
})

export type SetSkillEnabledInput = z.infer<typeof setSkillEnabledInputSchema>

/** 导入结果；失败时 message 说明原因 */
export const skillImportResultSchema = z.object({
  ok: z.boolean(),
  skill: skillViewSchema.nullable(),
  message: z.string().optional()
})

export type SkillImportResult = z.infer<typeof skillImportResultSchema>

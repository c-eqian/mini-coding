import { z } from 'zod'

/** diff 里的一行 */
export const diffLineSchema = z.object({
  kind: z.enum(['context', 'add', 'remove']),
  text: z.string()
})

export type DiffLine = z.infer<typeof diffLineSchema>

/**
 * 一组连续改动。
 * start 是这块第一行在原文件里的行号（1 基）；以新增开头时表示插入点。
 * 行里 kind 为 context / remove 的会消耗原文件的一行，据此可以按选择重建文件。
 */
export const diffHunkSchema = z.object({
  index: z.number(),
  start: z.number(),
  lines: z.array(diffLineSchema)
})

export type DiffHunk = z.infer<typeof diffHunkSchema>

/** 写操作在执行前给出的预览 */
export const editPreviewSchema = z.object({
  /** 相对项目根的路径 */
  path: z.string(),
  action: z.enum(['create', 'update']),
  beforeLines: z.number(),
  afterLines: z.number(),
  hunks: z.array(diffHunkSchema)
})

export type EditPreview = z.infer<typeof editPreviewSchema>

/** 「编辑前预览」开关；默认关，多数时候只想要痛快地改 */
export const editPreviewSettingSchema = z.object({
  enabled: z.boolean()
})

export type EditPreviewSetting = z.infer<typeof editPreviewSettingSchema>

/** 默认关闭：逐块确认会明显变慢，需要的人自己去打开 */
export function defaultEditPreviewSetting(): EditPreviewSetting {
  return { enabled: false }
}

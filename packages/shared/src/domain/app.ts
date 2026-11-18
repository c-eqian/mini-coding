import { z } from 'zod'

/** 关于页展示的运行时信息 */
export const appInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  electron: z.string(),
  chrome: z.string(),
  node: z.string(),
  platform: z.string(),
  /** 用户数据目录：数据库、技能、插件、主题都在这里 */
  userDataPath: z.string()
})

export type AppInfo = z.infer<typeof appInfoSchema>

/** 选中一个本地文件；渲染进程只拿到路径，不拿到内容 */
export const pickedFileSchema = z.object({
  path: z.string()
})

export type PickedFile = z.infer<typeof pickedFileSchema>

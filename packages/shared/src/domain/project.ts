import { z } from 'zod'

/** 项目：指向一个本地代码目录，会话按项目归档 */
export const projectSchema = z.object({
  id: z.string(),
  /** 展示用名称 */
  name: z.string().min(1),
  /** 项目根目录的绝对路径 */
  path: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number()
})

export type Project = z.infer<typeof projectSchema>

/** 新建项目的入参 */
export const createProjectInputSchema = projectSchema.pick({ name: true, path: true })

export type CreateProjectInput = z.infer<typeof createProjectInputSchema>

/** 通过系统目录选择框挑中的目录 */
export const pickedDirectorySchema = z.object({
  path: z.string().min(1),
  /** 目录名，直接拿来当项目名 */
  name: z.string().min(1)
})

export type PickedDirectory = z.infer<typeof pickedDirectorySchema>

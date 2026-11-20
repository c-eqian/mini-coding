import { z } from 'zod'

/** 数据目录状态：换目录要等重启，所以要能同时表达「正在用的」与「下次要用的」 */
export const dataDirStateSchema = z.object({
  /** 当前正在使用的目录 */
  current: z.string(),
  defaultPath: z.string(),
  /** 下次启动会切换到的目录；没有则为 null */
  pending: z.string().nullable(),
  /** 下次启动会把现有数据复制过去 */
  pendingCopy: z.boolean(),
  /** 上次启动切换或复制失败的原因 */
  lastError: z.string().nullable(),
  /** 是否已经改成自定义目录 */
  custom: z.boolean()
})

export type DataDirState = z.infer<typeof dataDirStateSchema>

export const dataDirChooseInputSchema = z.object({
  /** 目标目录；为空时由主进程弹出目录选择框 */
  directory: z.string().optional(),
  /** 是否把现有数据一起复制过去 */
  copyExisting: z.boolean()
})

export type DataDirChooseInput = z.infer<typeof dataDirChooseInputSchema>

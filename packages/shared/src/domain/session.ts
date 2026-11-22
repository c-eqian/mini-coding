import { z } from 'zod'
import { permissionModeSchema } from './permission'

/** 会话：一次连续的对话，归属某个项目，并绑定所用模型 */
export const sessionSchema = z.object({
  id: z.string(),
  /** 所属项目；为空表示游离会话 */
  projectId: z.string().nullable(),
  title: z.string(),
  /** 当前使用的模型连接；为空表示尚未选择 */
  modelConfigId: z.string().nullable(),
  /** 当前使用的具体模型标识；为空表示沿用连接的默认模型 */
  model: z.string().nullable(),
  /** 该会话的权限模式；为空表示沿用通用里的默认值（老会话） */
  permissionMode: permissionModeSchema.nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number()
})

export type Session = z.infer<typeof sessionSchema>

/** 新建会话的入参，缺省项由主进程补齐 */
export const createSessionInputSchema = z.object({
  projectId: z.string().nullable().optional(),
  title: z.string().min(1).optional(),
  modelConfigId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  /** 建会话时用的权限模式，缺省由主进程补成通用里的默认值 */
  permissionMode: permissionModeSchema.nullable().optional()
})

export type CreateSessionInput = z.infer<typeof createSessionInputSchema>

/** 切换会话所用模型的入参 */
export const setSessionModelInputSchema = z.object({
  id: z.string().min(1),
  modelConfigId: z.string().min(1),
  model: z.string().min(1)
})

export type SetSessionModelInput = z.infer<typeof setSessionModelInputSchema>

/** 切换会话所用权限模式的入参 */
export const setSessionPermissionModeInputSchema = z.object({
  id: z.string().min(1),
  mode: permissionModeSchema
})

export type SetSessionPermissionModeInput = z.infer<typeof setSessionPermissionModeInputSchema>

/** 查询会话列表的入参，projectId 为空表示不按项目过滤 */
export const listSessionInputSchema = z.object({
  projectId: z.string().nullable().optional()
})

export type ListSessionInput = z.infer<typeof listSessionInputSchema>

/** 重命名会话的入参 */
export const renameSessionInputSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1)
})

export type RenameSessionInput = z.infer<typeof renameSessionInputSchema>

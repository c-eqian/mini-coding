import { z } from 'zod'

/** 单个文件的改动状态，状态码沿用 git 的 XY 记法 */
export const gitFileStatusSchema = z.object({
  /** 相对仓库根目录的路径 */
  path: z.string(),
  /** 索引区状态：M / A / D / R / '?' 等，'.' 表示无改动 */
  indexStatus: z.string(),
  /** 工作区状态 */
  worktreeStatus: z.string(),
  /** 重命名前的路径 */
  originalPath: z.string().nullable()
})

export type GitFileStatus = z.infer<typeof gitFileStatusSchema>

/** 一个工作目录的仓库概况 */
export const gitRepositoryStateSchema = z.object({
  isRepo: z.boolean(),
  /** 仓库根目录，非仓库时为 null */
  root: z.string().nullable(),
  branch: z.string().nullable(),
  upstream: z.string().nullable(),
  ahead: z.number(),
  behind: z.number(),
  /** 已暂存的改动 */
  staged: z.array(gitFileStatusSchema),
  /** 尚未暂存的改动，含未跟踪文件 */
  unstaged: z.array(gitFileStatusSchema),
  /** 不是仓库或命令失败时的可读说明 */
  error: z.string().nullable()
})

export type GitRepositoryState = z.infer<typeof gitRepositoryStateSchema>

export const gitStatusInputSchema = z.object({
  projectPath: z.string().min(1)
})

export type GitStatusInput = z.infer<typeof gitStatusInputSchema>

const pathListSchema = z.array(z.string().min(1)).min(1, { message: '至少要选一个文件' })

export const gitPathListInputSchema = z.object({
  projectPath: z.string().min(1),
  paths: pathListSchema
})

export type GitPathListInput = z.infer<typeof gitPathListInputSchema>

/** 查看某个文件的差异；staged 表示看已暂存的那一份 */
export const gitDiffInputSchema = z.object({
  projectPath: z.string().min(1),
  path: z.string().min(1),
  staged: z.boolean(),
  /** 差异口径：工作区 / 暂存区 / 相对 HEAD（含两者）；不给时按 staged 推断 */
  mode: z.enum(['worktree', 'staged', 'head']).optional(),
  /** path 相对哪个目录；不给时视为相对仓库根（Git 面板的口径） */
  sourceRoot: z.string().optional()
})

export type GitDiffInput = z.infer<typeof gitDiffInputSchema>

/**
 * 差异结果。
 * kind 为 file 时 text 是新文件的全文（还没有 diff 可看），empty 表示没有内容。
 */
export const gitDiffSchema = z.object({
  path: z.string(),
  text: z.string(),
  kind: z.enum(['diff', 'file', 'empty']),
  truncated: z.boolean(),
  /** 二进制等无法给出文本差异时的说明 */
  note: z.string().nullable(),
  error: z.string().nullable()
})

export type GitDiff = z.infer<typeof gitDiffSchema>

export const gitCommitInputSchema = z.object({
  projectPath: z.string().min(1),
  message: z.string().min(1, { message: '提交信息不能为空' })
})

export type GitCommitInput = z.infer<typeof gitCommitInputSchema>

export const gitCommitResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  /** 无论成功与否都带上最新状态，界面据此刷新 */
  state: gitRepositoryStateSchema
})

export type GitCommitResult = z.infer<typeof gitCommitResultSchema>

export const gitSyncActionSchema = z.enum(['pull', 'push'])

export type GitSyncAction = z.infer<typeof gitSyncActionSchema>

export const gitSyncInputSchema = z.object({
  projectPath: z.string().min(1),
  action: gitSyncActionSchema
})

export type GitSyncInput = z.infer<typeof gitSyncInputSchema>

export const gitSyncResultSchema = z.object({
  ok: z.boolean(),
  message: z.string()
})

export type GitSyncResult = z.infer<typeof gitSyncResultSchema>

import { z } from 'zod'

/** 工作区条目：文件或目录；path 是相对项目根的路径，目录以 / 结尾 */
export const workspaceEntrySchema = z.object({
  path: z.string(),
  /** 名字，界面上突出显示 */
  name: z.string(),
  /** 所在目录，相对项目根；根目录下为空串 */
  directory: z.string(),
  type: z.enum(['file', 'dir'])
})

export type WorkspaceEntry = z.infer<typeof workspaceEntrySchema>

export const workspaceSearchInputSchema = z.object({
  projectPath: z.string().min(1),
  /** 搜索词；为空表示列出根目录 */
  query: z.string(),
  /** 最多返回多少条，默认 20 */
  limit: z.number().int().positive().max(100).optional()
})

export type WorkspaceSearchInput = z.infer<typeof workspaceSearchInputSchema>

export const workspaceListInputSchema = z.object({
  projectPath: z.string().min(1),
  /** 相对项目根的目录；空串表示根目录 */
  dir: z.string(),
  /** 可选的名字过滤 */
  query: z.string().optional(),
  /** 最多返回多少条，默认 50 */
  limit: z.number().int().positive().max(200).optional()
})

export type WorkspaceListInput = z.infer<typeof workspaceListInputSchema>

/**
 * 从一段输入里取出 `@` 引用的文件路径，去重并保持出现顺序。
 * 输入框插入的引用与用户手敲的写法在这里统一识别，注入内容时也以它为准。
 * 路径里有空格时用引号包起来，写成 `@"my docs/a.md"`，这种写法优先。
 */
export function extractFileRefs(text: string): string[] {
  const refs: string[] = []

  const push = (raw: string): void => {
    const path = raw.trim()
    if (path && !refs.includes(path)) refs.push(path)
  }

  let rest = text

  for (const match of text.matchAll(/(?:^|\s)@["“]([^"”]+)["”]/g)) {
    push(match[1])
    rest = rest.replace(match[0], ' ')
  }

  for (const match of rest.matchAll(/(?:^|\s)@([^\s@]+)/g)) {
    push(match[1])
  }

  return refs
}

/** 去掉正文里的 @ 文件引用；渲染层会把它们单独显示成 chip */
export function stripFileRefs(text: string): string {
  return text
    .replace(/(^|\s)@["“][^"”]+["”]/g, '$1')
    .replace(/(^|\s)@[^\s@]+/g, '$1')
}

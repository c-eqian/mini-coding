import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

const DEFAULT_LIMIT = 2000

export const readFileTool = defineTool({
  name: 'read_file',
  description: '读取文本文件，返回带行号的正文。大文件建议配合 offset 与 limit 分段读取。',
  risk: 'read',
  parameters: z.object({
    path: z.string().describe('文件路径，相对工作目录或绝对路径'),
    offset: z.number().int().positive().optional().describe('起始行号，从 1 开始'),
    limit: z.number().int().positive().optional().describe('最多读取的行数，默认 2000')
  }),
  summarize: (args) => `读取文件 ${args.path}`,
  async execute(args, context) {
    const target = resolveToolPath(args.path, context.workspaceRoot)
    const raw = await readFile(target, 'utf8')
    const lines = raw.split(/\r?\n/)

    const offset = (args.offset ?? 1) - 1
    const limit = args.limit ?? DEFAULT_LIMIT
    const slice = lines.slice(offset, offset + limit)

    const body = slice.map((line, index) => `${offset + index + 1}: ${line}`).join('\n')
    const hasMore = offset + slice.length < lines.length

    return hasMore ? `${body}\n…（内容被截断，文件共 ${lines.length} 行）` : body
  }
})

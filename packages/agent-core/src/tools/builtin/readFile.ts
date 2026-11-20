import { z } from 'zod'
import { DEFAULT_READ_LIMIT, readTextWindow } from '../../fileWindow'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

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
    const window = await readTextWindow(target, args.offset ?? 1, args.limit ?? DEFAULT_READ_LIMIT)

    return window.truncated
      ? `${window.text}\n…（内容被截断，文件共 ${window.totalLines} 行）`
      : window.text
  }
})

import { readdir } from 'node:fs/promises'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

export const listDirTool = defineTool({
  name: 'list_dir',
  description: '列出一个目录下的文件与子目录，子目录以 / 结尾。',
  risk: 'read',
  parameters: z.object({
    path: z.string().optional().describe('目录路径，默认工作目录根')
  }),
  summarize: (args) => `列出目录 ${args.path ?? '.'}`,
  async execute(args, context) {
    const target = resolveToolPath(args.path ?? '.', context.workspaceRoot)
    const entries = await readdir(target, { withFileTypes: true })

    const directories = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${entry.name}/`)
      .sort()
    const files = entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort()

    if (directories.length + files.length === 0) return `${target} 是空目录`

    return [`${target} 下的内容：`, ...directories, ...files].join('\n')
  }
})

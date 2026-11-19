import { readdir } from 'node:fs/promises'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

/** 单次列出的条目上限：超大目录会把上下文一次性撑爆 */
const MAX_ENTRIES = 500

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

    const total = directories.length + files.length
    if (total === 0) return `${target} 是空目录`

    const shown = [...directories, ...files].slice(0, MAX_ENTRIES)
    const hidden = total - shown.length
    const note = hidden > 0 ? `\n…（另有 ${hidden} 项未列出，已达上限 ${MAX_ENTRIES}）` : ''

    return [`${target} 下的内容：`, ...shown].join('\n') + note
  }
})

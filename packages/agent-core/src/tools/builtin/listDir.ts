import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

/** 单次列出的条目上限：超大目录会把上下文一次性撑爆 */
const MAX_ENTRIES = 500

export const listDirTool = defineTool({
  name: 'list_dir',
  description: '列出一个目录下的文件与子目录（子目录以 / 结尾），默认跳过 .gitignore 忽略的条目。',
  risk: 'read',
  parameters: z.object({
    path: z.string().optional().describe('目录路径，默认工作目录根'),
    include_ignored: z
      .boolean()
      .optional()
      .describe('是否连 .gitignore 忽略的条目一起列出，默认不列')
  }),
  summarize: (args) => `列出目录 ${args.path ?? '.'}`,
  async execute(args, context) {
    const target = resolveToolPath(args.path ?? '.', context.workspaceRoot)
    const all = await readdir(target, { withFileTypes: true })

    // 规则按项目根匹配，列项目外的目录时自然不受影响
    const ignore = args.include_ignored ? null : (context.ignore ?? null)
    const entries = ignore
      ? all.filter((entry) => !ignore.ignores(join(target, entry.name), entry.isDirectory()))
      : all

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

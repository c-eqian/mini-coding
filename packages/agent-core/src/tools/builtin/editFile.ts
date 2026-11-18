import { readFile, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'

/** 统计片段在文本中出现的次数 */
function countOccurrences(source: string, fragment: string): number {
  return source.split(fragment).length - 1
}

export const editFileTool = defineTool({
  name: 'edit_file',
  description:
    '在文件里做精确文本替换。old_string 必须在文件中唯一出现，否则需要补充上下文或开启 replace_all。',
  risk: 'write',
  parameters: z.object({
    path: z.string().describe('文件路径，相对工作目录或绝对路径'),
    old_string: z.string().describe('要被替换掉的原文，需包含足够上下文以保证唯一'),
    new_string: z.string().describe('替换后的内容'),
    replace_all: z.boolean().optional().describe('是否替换所有匹配项')
  }),
  summarize: (args) => `修改文件 ${args.path}`,
  async execute(args, context) {
    const target = resolveToolPath(args.path, context.workspaceRoot)
    const original = await readFile(target, 'utf8')

    const occurrences = countOccurrences(original, args.old_string)
    if (occurrences === 0) throw new Error('未在文件中找到 old_string 对应的内容')
    if (occurrences > 1 && !args.replace_all) {
      throw new Error(`old_string 匹配到 ${occurrences} 处，请补充上下文或设置 replace_all`)
    }

    const updated = args.replace_all
      ? original.split(args.old_string).join(args.new_string)
      : original.replace(args.old_string, args.new_string)

    await writeFile(target, updated, 'utf8')

    return `已修改 ${target}（替换 ${args.replace_all ? occurrences : 1} 处）`
  }
})

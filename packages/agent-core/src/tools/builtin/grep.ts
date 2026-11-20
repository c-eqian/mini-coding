import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { defineTool } from '../types'
import { walkFiles } from '../walk'

const DEFAULT_MAX_RESULTS = 100
/** 超过这个大小的文件直接跳过，避免把构建产物读进内存 */
const MAX_FILE_BYTES = 1024 * 1024

/** 只支持 * 与 ? 的简易通配，用于按文件名过滤 */
function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`)
}

export const grepTool = defineTool({
  name: 'grep',
  description: '按正则表达式搜索文件内容，返回命中的文件、行号与整行文本。',
  risk: 'read',
  parameters: z.object({
    pattern: z.string().describe('JavaScript 正则表达式'),
    path: z.string().optional().describe('搜索起点，默认工作目录根'),
    glob: z.string().optional().describe('按文件名过滤，例如 *.ts'),
    include_ignored: z
      .boolean()
      .optional()
      .describe('是否连 .gitignore 忽略的文件一起搜索，默认不搜'),
    max_results: z.number().int().positive().optional().describe('最多返回多少条匹配，默认 100')
  }),
  summarize: (args) => `搜索 ${args.pattern}`,
  async execute(args, context) {
    let expression: RegExp
    try {
      expression = new RegExp(args.pattern)
    } catch {
      throw new Error(`不是合法的正则表达式：${args.pattern}`)
    }

    const root = resolveToolPath(args.path ?? '.', context.workspaceRoot)
    const nameFilter = args.glob ? globToRegExp(args.glob) : null
    const maxResults = args.max_results ?? DEFAULT_MAX_RESULTS
    // 默认跳过 .gitignore 里的东西，模型也可以显式要求一起搜
    const ignore = args.include_ignored ? null : (context.ignore ?? null)

    const matches: string[] = []
    // 被跳过的文件也要说清楚，否则「搜不到」和「没搜」看起来一样
    const skipped = { large: 0, binary: 0, unreadable: 0 }

    for await (const file of walkFiles(root, {
      signal: context.signal,
      ignore,
      // 模型明确要求连忽略内容一起搜时，固定目录表也要让路，否则 .gitignore 常写的 dist/ 永远搜不到
      skipFixedDirectories: !args.include_ignored,
      onUnreadable: () => {
        skipped.unreadable += 1
      }
    })) {
      if (matches.length >= maxResults) break
      if (nameFilter && !nameFilter.test(basename(file))) continue

      try {
        const info = await stat(file)
        if (info.size > MAX_FILE_BYTES) {
          skipped.large += 1
          continue
        }

        const content = await readFile(file, 'utf8')
        // 含空字节基本可以判定为二进制文件
        if (content.includes('\u0000')) {
          skipped.binary += 1
          continue
        }

        const lines = content.split(/\r?\n/)
        for (let index = 0; index < lines.length; index += 1) {
          if (!expression.test(lines[index])) continue
          matches.push(`${file}:${index + 1}: ${lines[index].trim()}`)
          if (matches.length >= maxResults) break
        }
      } catch {
        skipped.unreadable += 1
        continue
      }
    }

    // 达到结果上限是提前结束的，这时再说「还有多少没搜」会误导
    const reachedLimit = matches.length >= maxResults
    const skippedTotal = skipped.large + skipped.binary + skipped.unreadable
    const note =
      !reachedLimit && skippedTotal > 0
        ? `\n（另有 ${skippedTotal} 个未参与搜索：过大 ${skipped.large}、二进制 ${skipped.binary}、不可读 ${skipped.unreadable}）`
        : ''

    if (matches.length === 0) {
      // 一条都没搜到时，要说清是「被 .gitignore 挡了」而不是「文件里没有」
      const ignoreNote = ignore ? '（已按 .gitignore 跳过被忽略的文件，可用 include_ignored 一并搜索）' : ''
      return `没有找到匹配内容${ignoreNote}${note}`
    }

    const suffix = reachedLimit ? `\n…（已达上限 ${maxResults} 条，可能还有更多）` : ''
    return matches.join('\n') + suffix + note
  }
})

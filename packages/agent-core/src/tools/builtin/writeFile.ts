import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import { resolveToolPath } from '../paths'
import { fileGrantScope } from '../grant'
import { defineTool } from '../types'

export const writeFileTool = defineTool({
  name: 'write_file',
  description: '写入文件，内容会整体覆盖原文件；父目录不存在时自动创建。',
  risk: 'write',
  parameters: z.object({
    path: z.string().describe('文件路径，相对工作目录或绝对路径'),
    content: z.string().describe('要写入的完整内容')
  }),
  summarize: (args) => `写入文件 ${args.path}`,
  grantScope: (args, workspaceRoot) => fileGrantScope(args.path, workspaceRoot),
  async execute(args, context) {
    const target = resolveToolPath(args.path, context.workspaceRoot)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, args.content, 'utf8')

    return `已写入 ${target}（${Buffer.byteLength(args.content, 'utf8')} 字节）`
  }
})

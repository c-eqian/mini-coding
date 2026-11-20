import { z } from 'zod'
import { defineTool } from '../types'

export const taskTool = defineTool({
  name: 'task',
  description:
    '把一件需要多步检索或探索的事派给子智能体：它有独立上下文，最终只回一段结论。适合「哪里用到了某个函数」「这几个文件各自做什么」这类需要翻很多地方、但主对话不需要中间过程的问题。描述里要写清楚你要什么结论。',
  risk: 'read',
  parameters: z.object({
    description: z.string().describe('要子智能体回答的问题，写清楚要什么结论'),
    tools: z.array(z.string()).optional().describe('额外允许它使用的工具名；默认只给只读工具')
  }),
  summarize: (args) => `派发子任务：${args.description.slice(0, 60)}`,
  async execute(args, context) {
    if (!context.task) return '当前环境不支持子任务，请自己用工具查。'

    try {
      const result = await context.task.run(
        { description: args.description, tools: args.tools },
        context.signal
      )

      const notes = [`${result.steps} 步`]
      if (result.truncated) notes.push('达到步数上限，结论可能不完整')
      if (result.usage) notes.push(`用掉 ${result.usage.totalTokens} tokens`)

      const body = result.summary.trim() || '（子智能体没有给出结论）'
      return `子智能体结论（${notes.join('，')}）：\n\n${body}`
    } catch (error) {
      return `子任务失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
})

export const TASK_TOOLS = [taskTool]

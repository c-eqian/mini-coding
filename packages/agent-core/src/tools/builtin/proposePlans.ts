import { z } from 'zod'
import { defineTool } from '../types'

/**
 * 请用户在候选方案里挑一条。
 * 只在计划模式下注册（capability 为 plan），其他模式模型看不到它。
 */
export const proposePlansTool = defineTool({
  name: 'propose_plans',
  description:
    '计划模式下向用户提出 2~4 个候选方案，由用户点选其中一个。调用后本次执行会一直等到用户做出选择，返回值里写明用户选了哪一条。用户选定后再输出详细方案。',
  risk: 'read',
  capability: 'plan',
  parameters: z.object({
    question: z.string().describe('一句话说明要用户定什么，例如「这次改动按哪种方案做」'),
    research: z
      .string()
      .optional()
      .describe('调研结论：项目现状与参考到的通用做法；没有联网时如实说明'),
    options: z
      .array(
        z.object({
          title: z.string().describe('一句话方案名'),
          summary: z.string().describe('两三句：怎么做、代价是什么'),
          tradeoffs: z.array(z.string()).optional().describe('可选的取舍要点')
        })
      )
      .min(2)
      .max(4)
      .describe('2~4 个候选方案')
  }),
  summarize: (args) => `给出 ${args.options.length} 个方案供选择`,
  async execute(args, context) {
    if (!context.requestChoice) {
      return '当前环境不支持向用户提问，请直接在正文里列出候选方案并请用户回复序号。'
    }

    const outcome = await context.requestChoice({
      question: args.question,
      research: args.research ?? null,
      options: args.options
    })

    return outcome.note
  }
})

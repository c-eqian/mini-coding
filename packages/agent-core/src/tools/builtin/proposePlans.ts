import { z } from 'zod'
import { defineTool } from '../types'

/**
 * 请用户在候选方案里挑一条。
 * 只在计划模式下注册（capability 为 plan），其他模式模型看不到它。
 */
export const proposePlansTool = defineTool({
  name: 'propose_plans',
  description:
    '计划模式下向用户提出 2~4 个候选方案，由用户点选其中一个。多个方案时必须给出推荐的一条和一句理由。调用后本次执行会一直等到用户做出选择，返回值里写明用户选了哪一条。用户选定后再输出详细方案。',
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
          title: z.string().max(20).describe('方案名，不超过 20 字'),
          summary: z
            .string()
            .max(60)
            .describe('怎么做，一句话讲清，不超过 60 字；不要展开优缺点'),
          tradeoffs: z
            .array(z.string().max(16))
            .max(2)
            .optional()
            .describe('最多两条、每条不超过 16 字的取舍要点')
        })
      )
      .min(2)
      .max(4)
      .describe('2~4 个候选方案'),
    recommendedIndex: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('推荐哪一条（从 0 开始）。多个方案时必填，挑最适合当前项目的那个'),
    recommendReason: z
      .string()
      .max(40)
      .optional()
      .describe('为什么推荐它，一句话讲清，不超过 40 字')
  }),
  summarize: (args) => `给出 ${args.options.length} 个方案供选择`,
  async execute(args, context) {
    if (!context.requestChoice) {
      return '当前环境不支持向用户提问，请直接在正文里列出候选方案并请用户回复序号。'
    }

    // 下标越界会让界面标错推荐项，这里先归一
    const recommended =
      typeof args.recommendedIndex === 'number' && args.options[args.recommendedIndex]
        ? args.recommendedIndex
        : null

    const outcome = await context.requestChoice({
      question: args.question,
      research: args.research ?? null,
      options: args.options,
      recommendedIndex: recommended,
      recommendReason: recommended === null ? null : (args.recommendReason ?? null)
    })

    return outcome.note
  }
})

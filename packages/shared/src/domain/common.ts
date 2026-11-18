import { z } from 'zod'

/** 仅需要一个标识的入参，例如删除、查询明细 */
export const idInputSchema = z.object({
  id: z.string().min(1)
})

export type IdInput = z.infer<typeof idInputSchema>

import { z } from 'zod'

/** 更新流程的状态；idle 会带上原因，便于界面如实说明为什么不检查 */
export const updateStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('idle'), reason: z.string().nullable() }),
  z.object({ status: z.literal('checking') }),
  z.object({ status: z.literal('current') }),
  z.object({
    status: z.literal('available'),
    version: z.string(),
    notes: z.string().nullable()
  }),
  z.object({ status: z.literal('downloading'), percent: z.number() }),
  z.object({ status: z.literal('ready'), version: z.string() }),
  z.object({ status: z.literal('error'), message: z.string() })
])

export type UpdateState = z.infer<typeof updateStateSchema>

export function defaultUpdateState(): UpdateState {
  return { status: 'idle', reason: null }
}

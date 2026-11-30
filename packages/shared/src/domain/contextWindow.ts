/** 上下文窗口统一按 1M 估算，模型配置里手填的优先 */
export const DEFAULT_CONTEXT_WINDOW = 1_000_000

export type ContextWindowSource = 'config' | 'default'

export interface ResolvedContextWindow {
  tokens: number
  source: ContextWindowSource
}

/** 手填优先，否则用统一的 1M */
export function resolveContextWindow(
  config: { contextWindow?: number | null } | null | undefined
): ResolvedContextWindow {
  const explicit = config?.contextWindow
  if (typeof explicit === 'number' && explicit > 0) return { tokens: explicit, source: 'config' }

  return { tokens: DEFAULT_CONTEXT_WINDOW, source: 'default' }
}

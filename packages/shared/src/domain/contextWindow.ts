/**
 * 常见模型的上下文窗口（tokens）。
 * 按顺序匹配，第一个命中的生效；表里没有的走 DEFAULT_CONTEXT_WINDOW。
 * 目标是给「上下文用了多少」一个合理的分母，不追求覆盖所有模型——
 * 不准的时候用户可以在模型配置里手填覆盖。
 */
const KNOWN_WINDOWS: { pattern: RegExp; tokens: number }[] = [
  { pattern: /^(gpt-4\.1|gpt-4o|gpt-4-turbo|o[1-4])/i, tokens: 128_000 },
  { pattern: /^gpt-3\.5/i, tokens: 16_385 },
  { pattern: /^gpt-4/i, tokens: 8_192 },
  { pattern: /^claude/i, tokens: 200_000 },
  { pattern: /^gemini/i, tokens: 1_048_576 },
  { pattern: /^llama-?3/i, tokens: 128_000 },
  { pattern: /^glm/i, tokens: 131_072 },
  { pattern: /^deepseek/i, tokens: 65_536 },
  { pattern: /^(qwen|mistral|mixtral|phi|gemma)/i, tokens: 32_768 }
]

/** 表里没有的模型按这个保守值算 */
export const DEFAULT_CONTEXT_WINDOW = 32_768

export type ContextWindowSource = 'config' | 'preset' | 'default'

export interface ResolvedContextWindow {
  tokens: number
  source: ContextWindowSource
}

/** 按模型名推断窗口大小；表里没有时返回 null */
export function lookupContextWindow(model: string | null | undefined): number | null {
  if (!model) return null

  const name = model.trim()
  if (!name) return null

  for (const entry of KNOWN_WINDOWS) {
    if (entry.pattern.test(name)) return entry.tokens
  }

  return null
}

/**
 * 解析实际使用的窗口大小：配置里手填的优先，其次按模型名推断，最后用默认值。
 * 一个连接可以挂多个模型，所以按「当前选中的模型」判断，而不是按连接。
 */
export function resolveContextWindow(
  config: { contextWindow?: number | null } | null | undefined,
  model: string | null | undefined
): ResolvedContextWindow {
  const explicit = config?.contextWindow
  if (typeof explicit === 'number' && explicit > 0) return { tokens: explicit, source: 'config' }

  const preset = lookupContextWindow(model)
  if (preset !== null) return { tokens: preset, source: 'preset' }

  return { tokens: DEFAULT_CONTEXT_WINDOW, source: 'default' }
}

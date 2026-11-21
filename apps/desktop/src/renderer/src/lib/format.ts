/**
 * token 这类量级用单位缩写，别一直甩原始数字：
 * 小于 1000 保持原数，千级用 k（12.4k），百万级用 M（1.23M）。
 */
export function formatTokens(value: number): string {
  if (!Number.isFinite(value)) return '—'

  const abs = Math.abs(value)

  if (abs >= 1_000_000) {
    return `${trimZeros((value / 1_000_000).toFixed(2))}M`
  }

  if (abs >= 1000) {
    return `${trimZeros((value / 1000).toFixed(1))}k`
  }

  return String(Math.round(value))
}

/** 精确值，给 title / 悬停提示用 */
export function exactTokens(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString() : '—'
}

/** 1.20 → 1.2，12.0 → 12 */
function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

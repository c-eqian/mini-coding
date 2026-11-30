/** 相对时间；超过一周显示具体日期 */
export function formatRelativeTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ''

  const diff = Date.now() - timestamp
  // 未来时间按「刚刚」处理
  if (diff < 60_000) return '刚刚'

  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes} 分钟前`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`

  const days = Math.floor(hours / 24)
  if (days <= 7) return `${days} 天前`

  // 超过一周显示日期，跨年带年份
  const date = new Date(timestamp)
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (date.getFullYear() === new Date().getFullYear()) return `${month}月${day}日`

  return `${date.getFullYear()}年${month}月${day}日`
}

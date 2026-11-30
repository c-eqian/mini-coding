/**
 * 把时间戳格式化成「刚刚 / 5 分钟前 / 3 小时前 / 2 天前」这样的相对时间。
 * 用于会话列表里展示上次活跃时间。
 */
export function formatRelativeTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ''

  const diff = Date.now() - timestamp
  // 时钟回拨或未来时间，一律按「刚刚」处理
  if (diff < 60_000) return '刚刚'

  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes} 分钟前`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`

  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`

  const months = Math.floor(days / 30)
  if (months < 12) return `${months} 个月前`

  return `${Math.floor(months / 12)} 年前`
}

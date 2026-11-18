/** 取首行内容作为会话标题 */
export function toSessionTitle(text: string): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.length > 20 ? `${singleLine.slice(0, 20)}…` : singleLine
}

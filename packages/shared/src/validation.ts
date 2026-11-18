import type { ZodError } from 'zod'

/**
 * 把校验报错整理成一句能直接显示给用户的话。
 * 带上出错的字段路径，用户改主题包之类的文件时才知道该动哪一项。
 */
export function describeValidationError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const field = issue.path.join('.')
      return field ? `${field} ${issue.message}` : issue.message
    })
    .join('；')
}

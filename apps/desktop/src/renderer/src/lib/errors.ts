/** 把任意抛出物转成可以展示给用户的一句话 */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

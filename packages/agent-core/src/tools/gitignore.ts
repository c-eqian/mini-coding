import { readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

/** 按项目根目录判断路径是否应被忽略 */
export interface IgnoreMatcher {
  /** 规则所在的目录；匹配时按相对它的路径做判断 */
  readonly base: string
  /** 传绝对路径即可，位于 base 之外的路径一律不忽略 */
  ignores: (absolutePath: string, isDirectory: boolean) => boolean
}

interface CompiledRule {
  matcher: RegExp
  negated: boolean
  /** 规则以 / 结尾，只对目录生效 */
  directoryOnly: boolean
}

/**
 * 把一条 gitignore 规则编译成正则。
 * 只实现常用语法（`*` / `**` / `?` / `!` / 前导与中间的斜杠 / 目录后缀 / `#` 注释），
 * 其余写法按字面处理——规则不完整时宁可少忽略，也不要误伤别的文件。
 */
function compileRule(rawLine: string): CompiledRule | null {
  let pattern = rawLine.trim()
  if (!pattern || pattern.startsWith('#')) return null

  let negated = false
  if (pattern.startsWith('!')) {
    negated = true
    pattern = pattern.slice(1)
  }

  let directoryOnly = false
  if (pattern.endsWith('/')) {
    directoryOnly = true
    pattern = pattern.slice(0, -1)
  }

  if (!pattern) return null

  // 以 / 开头、或中间含 / 的规则相对项目根匹配；其余在任意层级都能命中
  const anchored = pattern.startsWith('/') || pattern.slice(1).includes('/')
  const body = pattern.startsWith('/') ? pattern.slice(1) : pattern

  let source = ''
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]

    if (char === '*') {
      if (body[index + 1] !== '*') {
        source += '[^/]*'
        continue
      }

      // `**/` 可以跨层级，结尾的 `**` 匹配其后的所有内容
      if (body[index + 2] === '/') {
        source += '(?:.*/)?'
        index += 2
      } else {
        source += '.*'
        index += 1
      }
      continue
    }

    if (char === '?') {
      source += '[^/]'
      continue
    }

    source += /[.+^${}()|[\]\\]/.test(char) ? `\\${char}` : char
  }

  try {
    return {
      matcher: new RegExp(`^${anchored ? '' : '(?:.*/)?'}${source}$`),
      negated,
      directoryOnly
    }
  } catch {
    return null
  }
}

/** 解析 .gitignore 文本；没有有效规则时返回 null，调用方据此跳过整段逻辑 */
export function createIgnoreMatcher(base: string, content: string): IgnoreMatcher | null {
  const rules = content
    .split(/\r?\n/)
    .map((line) => compileRule(line))
    .filter((rule): rule is CompiledRule => rule !== null)

  if (rules.length === 0) return null

  return {
    base,

    ignores(absolutePath, isDirectory) {
      const relativePath = relative(base, absolutePath)
      // 项目根自身，以及项目根之外的路径，都不受这份规则约束
      if (!relativePath || relativePath.startsWith('..')) return false

      const path = relativePath.split(sep).join('/')

      // 后写的规则覆盖先写的，`!` 能把已经忽略的路径重新放回来
      let ignored = false
      for (const rule of rules) {
        if (rule.directoryOnly && !isDirectory) continue
        if (rule.matcher.test(path)) ignored = !rule.negated
      }

      return ignored
    }
  }
}

/** 读取项目根目录的 .gitignore；没有这个文件就不做任何忽略 */
export async function loadIgnoreMatcher(
  workspaceRoot: string | null
): Promise<IgnoreMatcher | null> {
  if (!workspaceRoot) return null

  try {
    return createIgnoreMatcher(
      workspaceRoot,
      await readFile(join(workspaceRoot, '.gitignore'), 'utf8')
    )
  } catch {
    return null
  }
}

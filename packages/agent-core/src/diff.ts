import type { DiffHunk, DiffLine } from '@mini-coding/shared'

/** 中间部分的比对规模上限：再大就直接给一整块，别在主进程里做无谓的计算 */
const MAX_DIFF_CELLS = 4_000_000

interface Op {
  kind: DiffLine['kind']
  text: string
  /** 这一行在原始文件里的位置；新增行取插入点 */
  original: number
}

/** 先剥掉首尾完全相同的行，剩下的才需要真正比对 */
function edgeLengths(before: string[], after: string[]): { head: number; tail: number } {
  const max = Math.min(before.length, after.length)

  let head = 0
  while (head < max && before[head] === after[head]) head += 1

  let tail = 0
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) {
    tail += 1
  }

  return { head, tail }
}

/** 中间部分的行级比对；超过规模上限时退化成「整体替换」 */
function diffMiddle(before: string[], after: string[]): Array<Omit<Op, 'original'>> {
  if (before.length === 0) return after.map((text) => ({ kind: 'add' as const, text }))
  if (after.length === 0) return before.map((text) => ({ kind: 'remove' as const, text }))

  if (before.length * after.length > MAX_DIFF_CELLS) {
    return [
      ...before.map((text) => ({ kind: 'remove' as const, text })),
      ...after.map((text) => ({ kind: 'add' as const, text }))
    ]
  }

  const rows = before.length
  const columns = after.length
  const width = columns + 1
  const table = new Uint32Array((rows + 1) * width)

  for (let row = rows - 1; row >= 0; row -= 1) {
    for (let column = columns - 1; column >= 0; column -= 1) {
      table[row * width + column] =
        before[row] === after[column]
          ? table[(row + 1) * width + column + 1] + 1
          : Math.max(table[(row + 1) * width + column], table[row * width + column + 1])
    }
  }

  const ops: Array<Omit<Op, 'original'>> = []
  let row = 0
  let column = 0

  while (row < rows && column < columns) {
    if (before[row] === after[column]) {
      ops.push({ kind: 'context', text: before[row] })
      row += 1
      column += 1
      continue
    }

    if (table[(row + 1) * width + column] >= table[row * width + column + 1]) {
      ops.push({ kind: 'remove', text: before[row] })
      row += 1
    } else {
      ops.push({ kind: 'add', text: after[column] })
      column += 1
    }
  }

  while (row < rows) {
    ops.push({ kind: 'remove', text: before[row] })
    row += 1
  }

  while (column < columns) {
    ops.push({ kind: 'add', text: after[column] })
    column += 1
  }

  return ops
}

function buildOps(before: string[], after: string[]): Op[] {
  const { head, tail } = edgeLengths(before, after)

  const ops: Array<Omit<Op, 'original'>> = [
    ...before.slice(0, head).map((text) => ({ kind: 'context' as const, text })),
    ...diffMiddle(before.slice(head, before.length - tail), after.slice(head, after.length - tail)),
    ...before.slice(before.length - tail).map((text) => ({ kind: 'context' as const, text }))
  ]

  let original = 1
  return ops.map((op) => {
    if (op.kind === 'add') return { ...op, original }
    const entry = { ...op, original }
    original += 1
    return entry
  })
}

/**
 * 行级 diff，按改动分成若干块，每块带上几行上下文。
 * 用「行号 + 行类型」描述，宿主据此可以只应用其中几块。
 */
export function diffHunks(before: string, after: string, contextLines = 3): DiffHunk[] {
  const ops = buildOps(before.split('\n'), after.split('\n'))
  const changed = ops
    .map((op, position) => (op.kind === 'context' ? -1 : position))
    .filter((position) => position >= 0)

  if (changed.length === 0) return []

  // 改动之间离得近就并成一块，避免上下文重复显示
  const groups: Array<{ from: number; to: number }> = []
  for (const position of changed) {
    const from = Math.max(0, position - contextLines)
    const to = Math.min(ops.length - 1, position + contextLines)
    const last = groups[groups.length - 1]

    if (last && from <= last.to + 1) {
      last.to = Math.max(last.to, to)
      continue
    }

    groups.push({ from, to })
  }

  return groups.map((group, index) => ({
    index,
    start: ops[group.from].original,
    lines: ops.slice(group.from, group.to + 1).map(({ kind, text }) => ({ kind, text }))
  }))
}

/**
 * 只应用被接受的块，其余保持原样。
 * 未接受的块不参与重建，它们对应的原文会原封不动地留在结果里。
 */
export function applyHunks(before: string, hunks: DiffHunk[], accepted: number[]): string {
  const lines = before.split('\n')
  const keep = new Set(accepted)
  const output: string[] = []
  let cursor = 0

  for (const hunk of hunks) {
    if (!keep.has(hunk.index)) continue

    const start = hunk.start - 1
    output.push(...lines.slice(cursor, start))

    for (const line of hunk.lines) {
      if (line.kind === 'remove') continue
      output.push(line.text)
    }

    cursor = start + hunk.lines.filter((line) => line.kind !== 'add').length
  }

  output.push(...lines.slice(cursor))
  return output.join('\n')
}

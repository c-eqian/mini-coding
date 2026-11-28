import { app } from 'electron'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SnapshotRollbackResult, SnapshotView } from '@mini-coding/shared'

/** 单个文件超过这个大小就不留底：备份不该比改动本身还贵 */
const MAX_FILE_BYTES = 512 * 1024
/** 一个回合的备份总量上限 */
const MAX_TURN_BYTES = 8 * 1024 * 1024
/** 每个会话保留多少个回合的检查点 */
const KEEP_TURNS = 20

/** 一条文件改动的前后状态 */
interface SnapshotEntry {
  /** 相对项目根的路径 */
  path: string
  /** 本次改动之前文件是否存在 */
  existed: boolean
  /** 备份文件名；没有可用备份时为 null */
  file: string | null
  bytes: number
  /** 没能留底的原因 */
  skippedReason: string | null
}

interface SnapshotManifest {
  turnId: string
  sessionId: string
  messageId: string | null
  /** 留底时的工作目录，回退时按它还原相对路径 */
  workspaceRoot: string
  createdAt: number
  entries: SnapshotEntry[]
  /** 无法自动还原的步骤说明 */
  opaque: string[]
  rolledBackAt: number | null
}

/** 在内存里累积的一次检查点；结束时才落成 manifest.json */
export interface Checkpoint {
  turnId: string
  sessionId: string
  messageId: string | null
  workspaceRoot: string
  dir: string
  createdAt: number
  bytes: number
  /** 绝对路径 → 条目；同一个文件只留第一次改动前的内容 */
  entries: Map<string, SnapshotEntry>
  opaque: string[]
}

function snapshotsRoot(): string {
  return join(app.getPath('userData'), 'snapshots')
}

function sessionDir(sessionId: string): string {
  return join(snapshotsRoot(), sessionId)
}

function turnDir(sessionId: string, turnId: string): string {
  return join(sessionDir(sessionId), turnId)
}

/**
 * 会话被删除时回收它的检查点。
 * 目录可能从未创建过，删不掉也不算错。
 */
export async function removeSnapshotsForSession(sessionId: string): Promise<void> {
  await rm(sessionDir(sessionId), { recursive: true, force: true }).catch(() => undefined)
}

/** 开始一次生成的检查点；没有工作目录时不留底 */
export function beginCheckpoint(
  sessionId: string,
  messageId: string | null,
  workspaceRoot: string | null
): Checkpoint | null {
  if (!workspaceRoot) return null

  const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  return {
    turnId,
    sessionId,
    messageId,
    workspaceRoot,
    dir: turnDir(sessionId, turnId),
    createdAt: Date.now(),
    bytes: 0,
    entries: new Map(),
    opaque: []
  }
}

/**
 * 在工具改写文件之前留一份原内容。
 * 同一个文件在一个回合里只留第一次——回退要回到的是「这一回合开始前」。
 */
export async function captureFile(checkpoint: Checkpoint | null, absolutePath: string): Promise<void> {
  if (!checkpoint || checkpoint.entries.has(absolutePath)) return

  const path = relative(checkpoint.workspaceRoot, absolutePath).split(sep).join('/')
  const record = (entry: SnapshotEntry): void => {
    checkpoint.entries.set(absolutePath, entry)
  }

  let info: Awaited<ReturnType<typeof stat>>
  try {
    info = await stat(absolutePath)
  } catch {
    // 确实还不存在：回退时把它删掉就是回到原状
    record({ path, existed: false, file: null, bytes: 0, skippedReason: null })
    return
  }

  if (info.size > MAX_FILE_BYTES) {
    record({
      path,
      existed: true,
      file: null,
      bytes: 0,
      skippedReason: `超过单文件上限 ${Math.round(MAX_FILE_BYTES / 1024)}KB`
    })
    return
  }

  if (checkpoint.bytes + info.size > MAX_TURN_BYTES) {
    record({ path, existed: true, file: null, bytes: 0, skippedReason: '超出单个回合的备份总量上限' })
    return
  }

  try {
    const content = await readFile(absolutePath)
    const name = `f${checkpoint.entries.size}`
    await mkdir(checkpoint.dir, { recursive: true })
    await writeFile(join(checkpoint.dir, name), content)

    checkpoint.bytes += content.byteLength
    record({ path, existed: true, file: name, bytes: content.byteLength, skippedReason: null })
  } catch {
    // 读不动但确实存在：既不能还原，也绝不能当作「不存在」去删
    record({ path, existed: true, file: null, bytes: 0, skippedReason: '备份失败' })
  }
}

/** 记下无法自动还原的步骤，回退时如实告诉用户 */
export function noteOpaque(checkpoint: Checkpoint | null, description: string): void {
  if (!checkpoint || checkpoint.opaque.includes(description)) return
  checkpoint.opaque.push(description)
}

/** 收尾：有文件改动才落盘，只读的一轮不留记录 */
export async function finishCheckpoint(checkpoint: Checkpoint | null): Promise<void> {
  if (!checkpoint || checkpoint.entries.size === 0) return

  const manifest: SnapshotManifest = {
    turnId: checkpoint.turnId,
    sessionId: checkpoint.sessionId,
    messageId: checkpoint.messageId,
    workspaceRoot: checkpoint.workspaceRoot,
    createdAt: checkpoint.createdAt,
    entries: [...checkpoint.entries.values()],
    opaque: checkpoint.opaque,
    rolledBackAt: null
  }

  try {
    await mkdir(checkpoint.dir, { recursive: true })
    await writeFile(
      join(checkpoint.dir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    )
    await pruneCheckpoints(checkpoint.sessionId)
  } catch {
    // 留底失败不该影响这一轮对话
  }
}

async function readManifests(sessionId: string): Promise<SnapshotManifest[]> {
  const root = sessionDir(sessionId)
  const names = await readdir(root).catch(() => [] as string[])
  const manifests: SnapshotManifest[] = []

  for (const name of names) {
    try {
      const raw = await readFile(join(root, name, 'manifest.json'), 'utf8')
      manifests.push(JSON.parse(raw) as SnapshotManifest)
    } catch {
      // 目录缺失或 manifest 损坏，跳过这一条
    }
  }

  return manifests.sort((left, right) => right.createdAt - left.createdAt)
}

/** 只保留最近的若干回合，避免备份无限增长 */
async function pruneCheckpoints(sessionId: string): Promise<void> {
  const manifests = await readManifests(sessionId)

  for (const manifest of manifests.slice(KEEP_TURNS)) {
    await rm(turnDir(sessionId, manifest.turnId), { recursive: true, force: true })
  }
}

/** 某个会话现有的检查点，最新的在前 */
export async function listCheckpoints(sessionId: string): Promise<SnapshotView[]> {
  const manifests = await readManifests(sessionId)

  return manifests.map((manifest) => ({
    turnId: manifest.turnId,
    messageId: manifest.messageId,
    createdAt: manifest.createdAt,
    fileCount: manifest.entries.length,
    bytes: manifest.entries.reduce((sum, entry) => sum + entry.bytes, 0),
    rolledBackAt: manifest.rolledBackAt,
    opaque: [...manifest.opaque, ...manifest.entries.map((entry) => entry.skippedReason).filter((reason): reason is string => Boolean(reason))]
  }))
}

/** 把一个回合的磁盘改动还原到检查点状态 */
export async function rollbackCheckpoint(
  sessionId: string,
  turnId: string
): Promise<SnapshotRollbackResult> {
  const dir = turnDir(sessionId, turnId)

  let manifest: SnapshotManifest
  try {
    manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as SnapshotManifest
  } catch {
    return { ok: false, restored: 0, removed: 0, message: '找不到这个回合的检查点' }
  }

  if (manifest.rolledBackAt) {
    return { ok: false, restored: 0, removed: 0, message: '这个回合已经回退过' }
  }

  let restored = 0
  let removed = 0
  const problems: string[] = []

  for (const entry of manifest.entries) {
    const target = resolve(manifest.workspaceRoot, entry.path)
    const rest = relative(manifest.workspaceRoot, target)

    // 路径本来由工具解析过，落盘时再挡一道，避免被改过的 manifest 写到项目外
    if (rest.startsWith('..') || isAbsolute(rest)) {
      problems.push(`${entry.path}：路径越界，已跳过`)
      continue
    }

    try {
      if (entry.file) {
        const content = await readFile(join(dir, entry.file))
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, content)
        restored += 1
        continue
      }

      if (!entry.existed) {
        await rm(target, { force: true })
        removed += 1
        continue
      }

      problems.push(`${entry.path}：${entry.skippedReason ?? '没有可用备份'}`)
    } catch (error) {
      problems.push(`${entry.path}：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  manifest.rolledBackAt = Date.now()
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8').catch(
    () => undefined
  )

  const parts = [`已还原 ${restored} 个文件`]
  if (removed > 0) parts.push(`删除了 ${removed} 个这一回合新建的文件`)

  const notes = [...manifest.opaque, ...problems]
  const message =
    notes.length > 0
      ? `${parts.join('，')}；另有 ${notes.length} 项无法自动处理：${notes.join('；')}`
      : parts.join('，')

  return { ok: true, restored, removed, message }
}

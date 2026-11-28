import { mkdirSync } from 'node:fs'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app } from 'electron'
import type { DataDirState } from '@mini-coding/shared'

/**
 * 默认数据目录。
 * 必须在把 userData 指到别处之前取到，所以放在模块顶层。
 */
const defaultUserData = app.getPath('userData')

/**
 * 数据目录的位置记录在默认目录下的小 JSON 里。
 * 不能存进数据库：数据库本身就在数据目录里，换目录后就读不到这条设置了。
 */
const locationFile = join(defaultUserData, 'data-directory.json')

/** 换目录时一起搬过去的内容；Chromium 的缓存不搬 */
const DATA_ITEMS = [
  'mini-coding.db',
  'mini-coding.db-wal',
  'mini-coding.db-shm',
  'skills',
  'plugins',
  'themes',
  'snapshots',
  'attachments',
  'previews'
]

interface LocationFile {
  /** 用户在设置里选的目录 */
  directory?: string
  /** 换目录时要求把现有数据复制过去，暂时还没做 */
  copyOnNextStart?: boolean
  /** 上次切换或复制失败的原因，设置页要如实显示 */
  lastError?: string | null
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function readLocationSync(): LocationFile {
  try {
    const parsed = JSON.parse(readFileSync(locationFile, 'utf8')) as LocationFile
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function readLocation(): Promise<LocationFile> {
  try {
    const parsed = JSON.parse(await readFile(locationFile, 'utf8')) as LocationFile
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function writeLocation(next: LocationFile): Promise<void> {
  await writeFile(locationFile, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
}

/**
 * 启动最早期调用（同步）：把 userData 指到用户选的目录。
 * 必须早于任何数据访问，也早于单实例锁（锁文件就放在 userData 下）。
 * 目录不存在时先建出来：setPath 不要求目录已存在，但后面写库会。
 */
export function applyDataDirSync(): void {
  const { directory } = readLocationSync()
  if (!directory || directory === defaultUserData) return

  try {
    mkdirSync(directory, { recursive: true })
    app.setPath('userData', directory)
  } catch {
    // 建不出来就继续用默认目录，失败原因留给设置页
  }
}

/**
 * 切换目录后把现有数据搬过去（复制，不搬移——出错时原数据一定还在）。
 * 必须在打开数据库之前 await 完成。
 */
export async function migrateDataDirIfNeeded(): Promise<void> {
  const location = await readLocation()
  if (!location.directory || !location.copyOnNextStart) return

  const target = app.getPath('userData')
  if (target === defaultUserData) {
    await writeLocation({ directory: location.directory, copyOnNextStart: false, lastError: null })
    return
  }

  try {
    for (const item of DATA_ITEMS) {
      const source = join(defaultUserData, item)
      const exists = await stat(source).then(
        () => true,
        () => false
      )
      if (!exists) continue

      // force: false —— 目标已有同名文件时不覆盖，避免破坏用户自己放进去的数据
      await cp(source, join(target, item), { recursive: true, force: false, errorOnExist: false })
    }

    await writeLocation({ directory: location.directory, copyOnNextStart: false, lastError: null })
  } catch (error) {
    await writeLocation({
      directory: location.directory,
      copyOnNextStart: false,
      lastError: `复制现有数据失败：${describe(error)}`
    })
  }
}

export async function getDataDirState(): Promise<DataDirState> {
  const location = await readLocation()
  const current = app.getPath('userData')
  const chosen = location.directory && location.directory !== defaultUserData ? location.directory : null

  return {
    current,
    defaultPath: defaultUserData,
    // 选的目录和当前用的还不是一个，说明要等下次启动
    pending: chosen && chosen !== current ? chosen : null,
    pendingCopy: location.copyOnNextStart === true,
    lastError: location.lastError ?? null,
    custom: current !== defaultUserData
  }
}

export async function chooseDataDir(directory: string, copyExisting: boolean): Promise<DataDirState> {
  const target = resolve(directory.trim())
  if (!target) throw new Error('目录不能为空')

  if (target === defaultUserData) return resetDataDir()

  // 先试着建目录并写一个探针文件，别等重启后才发现不可用
  await mkdir(target, { recursive: true })
  const probe = join(target, '.mini-coding-write-test')
  await writeFile(probe, 'ok', 'utf8')
  await rm(probe, { force: true })

  await writeLocation({ directory: target, copyOnNextStart: copyExisting, lastError: null })
  return getDataDirState()
}

export async function resetDataDir(): Promise<DataDirState> {
  await writeLocation({ copyOnNextStart: false, lastError: null })
  return getDataDirState()
}

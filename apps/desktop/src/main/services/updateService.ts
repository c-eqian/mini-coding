import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, type WebContents } from 'electron'
import electronUpdater from 'electron-updater'
import { IpcChannels, type UpdateState } from '@mini-coding/shared'

const { autoUpdater } = electronUpdater

/**
 * 自建更新源的覆盖地址。
 * 打包后默认读 electron-builder 生成的 app-update.yml；开发态或自建源时用这个环境变量指定，
 * 没有它且未打包就完全不碰更新，避免开发时误触发。
 */
const UPDATE_URL_ENV = 'MINI_CODING_UPDATE_URL'

let state: UpdateState = { status: 'idle', reason: null }
let target: WebContents | null = null
let initialized = false
/**
 * 是否已经配置好可用的更新源。
 * 不能用 state.status 代替：初始状态就是 idle，会让启动时的第一次检查直接返回。
 */
let enabled = false

function push(next: UpdateState): void {
  state = next
  if (target && !target.isDestroyed()) target.send(IpcChannels.updateState, next)
}

export function getUpdateState(): UpdateState {
  return state
}

/** 渲染进程挂上来时记住它，后续状态变化推给它 */
export function attachUpdateTarget(webContents: WebContents): UpdateState {
  target = webContents
  return state
}

export async function initUpdater(): Promise<void> {
  if (initialized) return
  initialized = true

  try {
    const overrideUrl = process.env[UPDATE_URL_ENV]?.trim()

    if (!app.isPackaged && !overrideUrl) {
      push({ status: 'idle', reason: '开发态不检查更新' })
      return
    }

    if (overrideUrl) {
      // 自建/调试用的源：写一份临时配置指过去，
      // 比 setFeedURL 稳——打包前的应用本来就没有 app-update.yml 可读。
      const configPath = join(app.getPath('userData'), 'update-feed.yml')
      await writeFile(configPath, `provider: generic\nurl: ${overrideUrl}\n`, 'utf8')

      autoUpdater.updateConfigPath = configPath
      // 指定了外部配置就得允许读取它，否则打包版会去读 app-update.yml 而那里没有这个地址
      autoUpdater.forceDevUpdateConfig = true
    }

    // 是否下载交给用户决定，别在后台悄悄拉几十兆
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    enabled = true

    autoUpdater.on('checking-for-update', () => push({ status: 'checking' }))
    autoUpdater.on('update-not-available', () => push({ status: 'current' }))
    autoUpdater.on('update-available', (info) =>
      push({
        status: 'available',
        version: info.version,
        notes: typeof info.releaseNotes === 'string' ? info.releaseNotes.slice(0, 2000) : null
      })
    )
    autoUpdater.on('download-progress', (progress) =>
      push({ status: 'downloading', percent: Math.max(0, Math.min(100, Math.round(progress.percent))) })
    )
    autoUpdater.on('update-downloaded', (info) => push({ status: 'ready', version: info.version }))
    autoUpdater.on('error', (error) =>
      push({ status: 'error', message: error instanceof Error ? error.message : String(error) })
    )

    void checkForUpdates()
  } catch (error) {
    // 更新不可用不该影响应用本体，但要在界面上说清楚
    push({ status: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!enabled) return state

  try {
    push({ status: 'checking' })
    await autoUpdater.checkForUpdates()
  } catch (error) {
    push({ status: 'error', message: error instanceof Error ? error.message : String(error) })
  }

  return state
}

export async function downloadUpdate(): Promise<UpdateState> {
  if (!enabled) return state

  try {
    await autoUpdater.downloadUpdate()
  } catch (error) {
    push({ status: 'error', message: error instanceof Error ? error.message : String(error) })
  }

  return state
}

/** 由用户点击触发：退出并运行安装包 */
export function quitAndInstall(): void {
  if (!enabled) return
  autoUpdater.quitAndInstall()
}

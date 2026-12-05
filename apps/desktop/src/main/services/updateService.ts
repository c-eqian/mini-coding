import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, type WebContents } from 'electron'
import electronUpdater from 'electron-updater'
import { IpcChannels, type UpdateState } from '@mini-coding/shared'

const { autoUpdater } = electronUpdater

/**
 * 自建更新源的覆盖地址。
 * 打包后默认读 electron-builder 生成的 app-update.yml；开发态或自建源时用这个环境变量指定。
 */
const UPDATE_URL_ENV = 'MINI_CODING_UPDATE_URL'

/** 启动后隔一会儿再查，别和首屏抢资源 */
const STARTUP_CHECK_DELAY_MS = 5000

let state: UpdateState = { status: 'idle', reason: null }
let target: WebContents | null = null
let initialized = false
/** 是否已经配置好可用的更新源 */
let enabled = false
/**
 * 当前这次检查是不是我们自己悄悄发起的。
 * 后台检查失败不该变成界面上的错误提示——用户没问，就别打扰。
 */
let silentCheck = false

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

/**
 * 读出更新源信息。
 * generic 源给出的是 url；GitHub 源给出的是 provider + owner + repo，没有 url 字段，
 * 所以不能只按 url 判定——两者都要认，否则 GitHub 源会被当成"没配置"。
 */
async function resolveFeed(): Promise<{ url: string | null; github: boolean }> {
  const overrideUrl = process.env[UPDATE_URL_ENV]?.trim()
  if (overrideUrl) return { url: overrideUrl, github: false }

  if (!app.isPackaged) return { url: null, github: false }

  try {
    const configPath = join(process.resourcesPath, 'app-update.yml')
    const content = await readFile(configPath, 'utf8')

    // GitHub 源：electron-updater 自己读这份配置就能定位 Releases，不需要我们再拼地址
    if (/^\s*provider:\s*['"]?github['"]?\s*$/m.test(content)) {
      return { url: null, github: true }
    }

    const match = content.match(/^\s*url:\s*(.+)$/m)
    const url = match ? match[1].trim().replace(/^['"]|['"]$/g, '') : null
    return { url, github: false }
  } catch {
    return { url: null, github: false }
  }
}

/**
 * `.invalid` 是保留域名，也是仓库里的占位值。
 * 它不是"配错了"，而是"还没配"——不能拿它去发请求，否则每次启动都是一次必然的 DNS 失败。
 */
function isPlaceholderFeed(url: string | null): boolean {
  if (!url) return true

  try {
    return new URL(url).hostname.endsWith('.invalid')
  } catch {
    return true
  }
}

export async function initUpdater(): Promise<void> {
  if (initialized) return
  initialized = true

  try {
    const feed = await resolveFeed()

    // GitHub 源由 electron-updater 直接读 app-update.yml 定位，这里只放行，不拼地址
    if (!feed.github && isPlaceholderFeed(feed.url)) {
      // 没配或仍是占位源：完全不碰网络，也不注册任何监听
      push({ status: 'idle', reason: null })
      return
    }

    // 用环境变量指定时必须写一份临时配置指过去：
    // 打包前的应用本来就没有 app-update.yml 可读，而 setFeedURL 在这种情况下不生效。
    if (!feed.github && process.env[UPDATE_URL_ENV]?.trim()) {
      const configPath = join(app.getPath('userData'), 'update-feed.yml')
      await writeFile(configPath, `provider: generic\nurl: ${feed.url}\n`, 'utf8')

      autoUpdater.updateConfigPath = configPath
      autoUpdater.forceDevUpdateConfig = true
    }

    // 是否下载交给用户决定，别在后台悄悄拉几十兆
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    // Windows 的差分下载要先拉旧安装包的 blockmap，网络稍差就会卡在准备阶段，
    // 进度也按「差异块」算、看着像不动。统一走全量下载，进度按文件大小算，稳。
    autoUpdater.disableDifferentialDownload = true
    // 默认的 logger 会往控制台堆整段堆栈，界面上已经有结论了；
    // 排查更新问题时设 MINI_CODING_UPDATE_DEBUG=1 可以打开
    autoUpdater.logger = process.env.MINI_CODING_UPDATE_DEBUG ? console : null
    enabled = true

    autoUpdater.on('checking-for-update', () => {
      if (!silentCheck) push({ status: 'checking' })
    })
    autoUpdater.on('update-not-available', () => {
      if (!silentCheck) push({ status: 'current' })
    })
    autoUpdater.on('update-available', (info) =>
      push({
        status: 'available',
        version: info.version,
        notes: typeof info.releaseNotes === 'string' ? info.releaseNotes.slice(0, 2000) : null
      })
    )
    autoUpdater.on('download-progress', (progress) => {
      // percent 在拿不到总大小时可能是 NaN / Infinity，先兜成 0，免得进度条宽度失效
      const percent = Number.isFinite(progress.percent) ? progress.percent : 0
      push({ status: 'downloading', percent: Math.max(0, Math.min(100, Math.round(percent))) })
    })
    autoUpdater.on('update-downloaded', (info) => push({ status: 'ready', version: info.version }))
    autoUpdater.on('error', (error) => {
      const message = error instanceof Error ? error.message : String(error)
      // 后台自查失败只留日志：界面上不该因为用户没关心的事冒出红条
      if (silentCheck) {
        console.warn('[update] 后台检查更新失败（已静默）：', message)
        return
      }
      push({ status: 'error', message })
    })

    // 启动后静默查一次：查到新版本会推 available，由界面弹窗确认
    setTimeout(() => void checkForUpdates({ silent: true }), STARTUP_CHECK_DELAY_MS)
  } catch (error) {
    // 更新不可用不该影响应用本体，也不该在启动时弹东西：只记日志
    console.warn('[update] 初始化失败：', error instanceof Error ? error.message : error)
    push({ status: 'idle', reason: null })
  }
}

/**
 * 检查更新。
 * silent 为 true 时不推 checking / current / error——界面完全安静，只有真的发现新版本才会冒出来。
 */
export async function checkForUpdates(options: { silent: boolean } = { silent: true }): Promise<UpdateState> {
  if (!enabled) return state

  silentCheck = options.silent

  try {
    if (!options.silent) push({ status: 'checking' })
    await autoUpdater.checkForUpdates()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (options.silent) {
      console.warn('[update] 后台检查更新失败（已静默）：', message)
    } else {
      push({ status: 'error', message })
    }
  } finally {
    silentCheck = false
  }

  return state
}

export async function downloadUpdate(): Promise<UpdateState> {
  if (!enabled) return state

  // 先把界面切到下载中：首个进度事件要等连接建立后才来，期间不能一直停在「可下载」
  if (state.status !== 'downloading') push({ status: 'downloading', percent: 0 })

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

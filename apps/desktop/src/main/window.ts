import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, nativeImage, screen, shell, type NativeImage } from 'electron'
import { IpcChannels } from '@mini-coding/shared'

let mainWindow: BrowserWindow | null = null
let quickWindow: BrowserWindow | null = null

/**
 * 应用图标：build/ 与 out/ 同级，开发与打包后都是这个相对位置。
 * 打包配置里把 build/icon.png 带进了产物，所以安装之后也读得到。
 * 文件缺失时返回 null，交回系统默认图标，不影响启动。
 */
function appIcon(): NativeImage | null {
  const file = join(__dirname, '../../build/icon.png')
  if (!existsSync(file)) return null

  const image = nativeImage.createFromPath(file)
  return image.isEmpty() ? null : image
}

/**
 * 取主窗口。
 * 不能用 getAllWindows()[0]：迷你弹窗打开后它可能排在最前面，
 * 结果把消息发给弹窗自己。
 */
export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
}

/**
 * 创建主窗口。
 * 使用无边框模式（frame: false），标题栏与状态栏由渲染进程自实现。
 * 打开 plugins 是为了让内置的 PDF 查看器能在预览区工作。
 */
export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    frame: false,
    // 无边框窗口看不到标题栏图标，但任务栏用的就是这个
    icon: appIcon() ?? undefined,
    backgroundColor: '#141417',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      plugins: true
    }
  })

  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  // 等首屏渲染完成再显示，避免白屏闪烁
  window.on('ready-to-show', () => window.show())

  // 最大化状态同步给渲染进程，用于切换标题栏上的图标
  window.on('maximize', () => window.webContents.send(IpcChannels.windowMaximizedChanged, true))
  window.on('unmaximize', () => window.webContents.send(IpcChannels.windowMaximizedChanged, false))

  // 外部链接交由系统浏览器打开，不在应用内新开窗口
  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

/**
 * 迷你输入框：无边框小窗，跟随鼠标所在显示器居中，失焦即收起。
 * 它自己不发起生成，提交的内容转发给主窗口处理。
 */
export function showQuickWindow(): BrowserWindow {
  if (!quickWindow || quickWindow.isDestroyed()) {
    quickWindow = new BrowserWindow({
      width: 560,
      height: 148,
      show: false,
      frame: false,
      resizable: false,
      movable: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      icon: appIcon() ?? undefined,
      backgroundColor: '#141417',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    quickWindow.on('blur', () => quickWindow?.hide())
    quickWindow.on('closed', () => {
      quickWindow = null
    })

    if (process.env.ELECTRON_RENDERER_URL) {
      void quickWindow.loadURL(new URL('quick.html', `${process.env.ELECTRON_RENDERER_URL}/`).toString())
    } else {
      void quickWindow.loadFile(join(__dirname, '../renderer/quick.html'))
    }
  }

  // 就地出现在鼠标所在的屏幕上，比固定居中更贴近「随时唤起」的用法
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const bounds = quickWindow.getBounds()

  quickWindow.setPosition(
    Math.round(display.workArea.x + (display.workArea.width - bounds.width) / 2),
    Math.round(display.workArea.y + display.workArea.height * 0.22)
  )

  quickWindow.show()
  quickWindow.focus()
  return quickWindow
}

export function hideQuickWindow(): void {
  quickWindow?.hide()
}

/**
 * 从仓库根目录的 diagram.svg 生成应用图标。
 *
 * 那张图是横向的文字标志（约 3.7:1），直接压进 1:1 图标会让文字糊成一团，
 * 因此只取其中的图形标记：渐变圆角方块、天线与 </>。
 * 做法是把 viewBox 收到图形那块，文字自然落在画布之外被裁掉。
 *
 * 用法：pnpm --filter @mini-coding/desktop icon
 */
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { app, BrowserWindow } = require('electron')

const SIZE = 512
/** 图形标记在 diagram.svg 里的位置（外坐标），四周留出余量 */
const ICON_VIEW_BOX = '30 25 100 100'
const SOURCE = join(__dirname, '../../../diagram.svg')
const TARGET = join(__dirname, '../build/icon.png')

async function main() {
  // 原文只改两处：viewBox 收到图形那块，尺寸撑到画布
  const svg = readFileSync(SOURCE, 'utf8')
    .replace(/viewBox="[^"]*"/, `viewBox="${ICON_VIEW_BOX}"`)
    .replace('<svg', `<svg width="${SIZE}" height="${SIZE}"`)

  const html = `<!doctype html><html><head><meta charset="UTF-8" /><style>
    html, body { margin: 0; width: ${SIZE}px; height: ${SIZE}px; background: transparent; }
    svg { display: block; }
  </style></head><body>${svg}</body></html>`

  await app.whenReady()

  const window = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    show: false,
    frame: false,
    transparent: true
  })

  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  // 等一帧，确保渐变已经画上
  await new Promise((resolve) => setTimeout(resolve, 400))

  const image = await window.webContents.capturePage()
  mkdirSync(join(__dirname, '../build'), { recursive: true })
  writeFileSync(TARGET, image.toPNG())

  console.log(`图标已生成：${TARGET}（${image.getSize().width}x${image.getSize().height}）`)
  app.exit(0)
}

main().catch((error) => {
  console.error('生成图标失败：', error)
  app.exit(1)
})

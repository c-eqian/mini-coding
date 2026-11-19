/**
 * 从仓库根目录的 diagram.svg 生成应用图标。
 *
 * 源文件本身就是正方形的图标源（512×512，四周留了余量），
 * 因此按它自己的 viewBox 渲染到画布上即可，不做任何裁切。
 * 换了图形之后跑 `pnpm icon` 重新生成，再重新构建即可。
 *
 * 用法：pnpm --filter @mini-coding/desktop icon
 */
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { app, BrowserWindow } = require('electron')

const SIZE = 512
const SOURCE = join(__dirname, '../../../diagram.svg')
const TARGET = join(__dirname, '../build/icon.png')

async function main() {
  const source = readFileSync(SOURCE, 'utf8')
  // 只把宽高撑到画布尺寸，viewBox 与内容原样保留
  const svg = source.replace(/<svg([^>]*)>/, (match, attributes) => {
    const cleaned = attributes
      .replace(/\swidth="[^"]*"/, '')
      .replace(/\sheight="[^"]*"/, '')

    return `<svg${cleaned} width="${SIZE}" height="${SIZE}">`
  })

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

/**
 * 界面套件：用 CDP 驱动构建产物，覆盖新加的交互与既有的位置约定。
 * 参数：<截图目录> <调试端口>
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const outDir = process.argv[2] ?? '.'
const PORT = process.argv[3] ?? '9240'
const failures = []

function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✓ ${label}`)
    return
  }

  failures.push(label)
  console.log(`  ✗ ${label}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

async function findPageUrl() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = targets.find((target) => target.type === 'page' && target.url.includes('index.html'))
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl
    } catch {
      // 还没起来
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('DevTools 端口未就绪')
}

const socket = new WebSocket(await findPageUrl())
await new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = reject
})

let nextId = 1
const pending = new Map()
socket.onmessage = (event) => {
  const message = JSON.parse(event.data)
  const resolver = pending.get(message.id)
  if (!resolver) return
  pending.delete(message.id)
  resolver(message)
}

function send(method, params = {}) {
  const id = nextId
  nextId += 1
  return new Promise((resolve) => {
    pending.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  })
  if (response.result?.exceptionDetails) {
    throw new Error(JSON.stringify(response.result.exceptionDetails.exception))
  }
  return response.result?.result?.value
}

const sleep = (ms) => evaluate(`new Promise((resolve) => setTimeout(resolve, ${ms}))`)

async function waitFor(expression, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true
    await sleep(200)
  }
  return false
}

async function shot(name) {
  const response = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(outDir, name), Buffer.from(response.result.data, 'base64'))
}

/** 发一个带 Ctrl 的组合键到窗口 */
async function pressKey(key, extra = {}) {
  const base = { key, code: key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), modifiers: 2 }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...extra })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base, ...extra })
}

await send('Page.enable')
await send('Runtime.enable')
await waitFor(`document.querySelector('textarea') !== null`, 40000)
await sleep(1500)

await evaluate(`(() => {
  window.__verify = {
    text: () => document.body.textContent,
    panel: () => document.querySelector('section[aria-label="设置"]'),
    sidebar: () => document.querySelector('aside[aria-label="会话列表"]'),
    click(ariaLabel) {
      const found = document.querySelector('[aria-label="' + ariaLabel + '"]')
      if (!found) return 'not-found'
      found.click()
      return 'ok'
    },
    clickText(text) {
      const found = [...document.querySelectorAll('button')].find(
        (item) => item.textContent.trim() === text
      )
      if (!found) return 'not-found'
      found.click()
      return 'ok'
    }
  }
  return 'ready'
})()`)

console.log('基本渲染与种子数据')
check('侧栏有种子项目', await waitFor(`window.__verify.sidebar()?.textContent.includes('验证项目')`))
check('侧栏有种子会话', (await evaluate(`window.__verify.sidebar().textContent`)).includes('复制验证'))
check('会话里的代码块已渲染', await waitFor(`document.querySelector('.markdown-body pre') !== null`))
await shot('ui-01-session.png')

console.log('\n代码块复制')
check(
  '代码块上有复制按钮',
  (await evaluate(`document.querySelector('pre')?.parentElement?.querySelector('[aria-label="复制代码"]') !== null`)) === true
)
check(
  '点击后给出反馈',
  (await evaluate(`(() => {
    const button = document.querySelector('[aria-label="复制代码"]')
    if (!button) return 'not-found'
    button.click()
    return 'ok'
  })()`)) === 'ok'
)
check('按钮变成已复制', await waitFor(`window.__verify.text().includes('已复制')`))

console.log('\n快捷键')
check('Ctrl+B 收起左侧栏', await (async () => {
  await pressKey('b')
  return waitFor(`window.__verify.sidebar() === null`)
})())
check('Ctrl+B 再展开', await (async () => {
  await pressKey('b')
  return waitFor(`window.__verify.sidebar() !== null`)
})())

check('Ctrl+, 打开设置', await (async () => {
  await pressKey(',')
  return waitFor(`window.__verify.panel() !== null`)
})())
check('Esc 关闭设置', await (async () => {
  await pressKey('Escape')
  return waitFor(`window.__verify.panel() === null`)
})())

check('Ctrl+L 聚焦输入框', await (async () => {
  await evaluate(`document.activeElement?.blur()`)
  await pressKey('l')
  await sleep(300)
  return (await evaluate(`document.activeElement?.tagName`)) === 'TEXTAREA'
})())

console.log('\nPDF 预览')
check(
  '存在 doc.pdf 的预览入口',
  await waitFor(`[...document.querySelectorAll('button')].some((item) =>
    item.textContent.trim().startsWith('预览doc.pdf')
  )`)
)
check(
  '点击预览',
  (await evaluate(`(() => {
    const found = [...document.querySelectorAll('button')].find((item) =>
      item.textContent.trim().startsWith('预览doc.pdf')
    )
    if (!found) return 'not-found'
    found.click()
    return 'ok'
  })()`)) === 'ok'
)
check('预览面板打开', await waitFor(`document.querySelector('aside[aria-label="预览"] iframe') !== null`))
check(
  'PDF 走预览协议',
  (await evaluate(`(() => {
    const frame = document.querySelector('aside[aria-label="预览"] iframe')
    return frame ? frame.getAttribute('src') : null
  })()`))?.startsWith('mc-preview://') === true
)
await sleep(2500)
await shot('ui-03-pdf.png')

console.log('\n工具栏与状态栏')
const switcherRect = await evaluate(`(() => {
  const node = document.querySelector('[aria-label="切换模型"]')
  if (!node) return null
  const box = node.getBoundingClientRect()
  return { right: Math.round(box.right) }
})()`)
const settingsRect = await evaluate(`(() => {
  const node = document.querySelector('[aria-label="设置"]')
  if (!node) return null
  const box = node.getBoundingClientRect()
  return { left: Math.round(box.left), top: Math.round(box.top) }
})()`)
check('模型下拉在标题栏', switcherRect !== null, switcherRect)
check('设置在模型下拉右侧', switcherRect && settingsRect && switcherRect.right <= settingsRect.left, {
  switcherRect,
  settingsRect
})
check('设置按钮处于顶部区域', settingsRect?.top < 100, settingsRect)

const footer = await evaluate(`(() => {
  const node = document.querySelector('footer')
  return { buttons: node.querySelectorAll('button').length, text: node.textContent }
})()`)
check('状态栏没有按钮', footer.buttons === 0, footer.buttons)
check('状态栏仍显示项目', footer.text.includes('验证项目'), footer.text)

console.log('\n附件入口')
check(
  '回形针可点击',
  (await evaluate(`(() => {
    const node = document.querySelector('[aria-label="插入文件路径"]')
    return node ? node.disabled : 'not-found'
  })()`)) === false
)

console.log('\n关于页')
await pressKey(',')
await waitFor(`window.__verify.panel() !== null`)
await evaluate(`window.__verify.clickText('关于')`)
await sleep(900)
const aboutText = await evaluate(`window.__verify.panel().textContent`)
check('显示版本号', /\d+\.\d+\.\d+/.test(aboutText), aboutText.slice(0, 120))
check('显示构建信息', aboutText.includes('Electron') && aboutText.includes('Chromium'))
check('显示快捷键表', aboutText.includes('Ctrl / ⌘ + L'), aboutText.slice(0, 400))
check('显示数据目录入口', (await evaluate(`document.querySelector('[aria-label="打开数据目录"]') !== null`)) === true)
await shot('ui-02-about.png')
await pressKey('Escape')
await waitFor(`window.__verify.panel() === null`)

console.log('\n内置能力')
await pressKey(',')
await waitFor(`window.__verify.panel() !== null`)
await evaluate(`window.__verify.clickText('技能')`)
await sleep(900)
const skillsText = await evaluate(`window.__verify.panel().textContent`)
check('技能页标出内置', skillsText.includes('内置'), skillsText.slice(0, 200))
check(
  '技能页有恢复入口',
  (await evaluate(`document.querySelector('[aria-label="恢复内置技能"]') !== null`)) === true
)

await evaluate(`window.__verify.clickText('插件')`)
await sleep(900)
const pluginsText = await evaluate(`window.__verify.panel().textContent`)
check('插件页标出内置', pluginsText.includes('内置'), pluginsText.slice(0, 200))
check(
  '插件页有恢复入口',
  (await evaluate(`document.querySelector('[aria-label="恢复内置插件"]') !== null`)) === true
)
await shot('ui-04-builtin.png')
await pressKey('Escape')
await waitFor(`window.__verify.panel() === null`)

console.log('\n文案规则')
const pageText = await evaluate(`window.__verify.text()`)
for (const sentence of ['聊天记录本身不会被改动', '弹窗只是入口', '改动的暂存与提交都在这里完成']) {
  check(`已删除「${sentence}」`, !pageText.includes(sentence))
}

console.log(`\n（共 ${failures.length} 项失败）`)
console.log(failures.length === 0 ? '界面套件全部通过' : `失败项：${failures.join('、')}`)
socket.close()
process.exit(failures.length === 0 ? 0 : 1)

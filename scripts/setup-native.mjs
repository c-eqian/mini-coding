// 准备本机运行时所需的原生产物，可重复执行、已就绪时会自动跳过。
//
// 处理两件事：
//   1. Electron 二进制：electron 包的安装脚本用 extract-zip 解压，
//      一旦某个文件被实时防护之类的进程占用就会整体中断，这里改用 tar 补齐；
//   2. better-sqlite3 预编译产物：它在 Electron 中运行需要 Electron ABI 的二进制，
//      而源码编译依赖 Python / MSVC 工具链，因此直接从镜像取对应 ABI 的产物。
//
// 用法：pnpm setup:native

import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

// 从桌面应用解析依赖，因为 electron 与 better-sqlite3 都是它的依赖
const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url))

const ELECTRON_MIRROR = process.env.ELECTRON_MIRROR ?? 'https://npmmirror.com/mirrors/electron/'
const SQLITE_MIRROR =
  process.env.NATIVE_MIRROR ?? 'https://registry.npmmirror.com/-/binary/better-sqlite3'

const electronPackageDir = dirname(require.resolve('electron/package.json'))
const electronVersion = require('electron/package.json').version
const electronBinaryName = process.platform === 'win32' ? 'electron.exe' : 'electron'

const sqlitePackageDir = dirname(require.resolve('better-sqlite3/package.json'))
const sqliteVersion = require('better-sqlite3/package.json').version

/** 让 Electron 自己报告 ABI 号，省去维护「Electron 版本 -> ABI」映射表 */
function resolveElectronAbi(electronBinary) {
  return execFileSync(electronBinary, ['-p', 'process.versions.modules'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8'
  }).trim()
}

async function download(url, destination) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`下载失败（HTTP ${response.status}）：${url}`)
  }
  writeFileSync(destination, Buffer.from(await response.arrayBuffer()))
}

/** 解压压缩包到目标目录，用 tar 以便单个文件失败时继续处理其余条目 */
function extract(archivePath, destination) {
  mkdirSync(destination, { recursive: true })
  try {
    execFileSync('tar', ['-xf', archivePath, '-C', destination], { stdio: 'inherit' })
  } catch {
    // tar 遇到个别无法覆盖的文件会返回非 0，其余条目已经解压完成，
    // 这里不直接失败，交由调用方校验关键文件是否存在。
  }
}

/** 确保 Electron 二进制解压完整，并写好指向可执行文件的 path.txt */
async function ensureElectronBinary() {
  const distDir = join(electronPackageDir, 'dist')
  const binaryPath = join(distDir, electronBinaryName)

  if (!existsSync(binaryPath) || !existsSync(join(distDir, 'version'))) {
    const targetPlatform = `${process.platform}-${process.arch}`
    const assetName = `electron-v${electronVersion}-${targetPlatform}.zip`
    const url = `${ELECTRON_MIRROR}${electronVersion}/${assetName}`
    console.log(`下载 ${url}`)

    const archivePath = join(tmpdir(), assetName)
    await download(url, archivePath)
    extract(archivePath, distDir)

    if (!existsSync(binaryPath)) {
      throw new Error(`解压后未找到 ${electronBinaryName}，请检查 ${url}`)
    }
  }

  // electron 包依赖 path.txt 定位可执行文件，缺它会报 "Electron uninstall"
  writeFileSync(join(electronPackageDir, 'path.txt'), electronBinaryName)
  console.log(`Electron 二进制就绪：${binaryPath}`)
  return binaryPath
}

/** 确保 better-sqlite3 使用与当前 Electron ABI 匹配的预编译产物 */
async function ensureSqlitePrebuild(electronBinary) {
  const abi = resolveElectronAbi(electronBinary)
  const releaseDir = join(sqlitePackageDir, 'build', 'Release')
  const stampPath = join(releaseDir, '.prebuild-abi')

  // 已是对应 ABI 的产物则跳过
  if (existsSync(stampPath) && readFileSync(stampPath, 'utf8').trim() === abi) {
    console.log(`better-sqlite3 已匹配 Electron ABI ${abi}，跳过`)
    return
  }

  const assetName = `better-sqlite3-v${sqliteVersion}-electron-v${abi}-${process.platform}-${process.arch}.tar.gz`
  const url = `${SQLITE_MIRROR}/v${sqliteVersion}/${assetName}`
  console.log(`下载 ${url}`)

  const archivePath = join(tmpdir(), assetName)
  await download(url, archivePath)
  extract(archivePath, sqlitePackageDir)

  const binaryPath = join(releaseDir, 'better_sqlite3.node')
  if (!existsSync(binaryPath)) {
    throw new Error(`解压后未找到 better_sqlite3.node，请检查 ${url}`)
  }

  // 记录本次产物对应的 ABI，便于下次直接跳过
  writeFileSync(stampPath, abi)
  console.log(`better-sqlite3 就绪：${binaryPath}（ABI ${abi}）`)
}

async function main() {
  const electronBinary = await ensureElectronBinary()
  await ensureSqlitePrebuild(electronBinary)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})

/**
 * pnpm verify：主进程套件 + 界面套件。
 * 产物与运行数据都放在系统临时目录，跑完清理，不在项目里留垃圾。
 * 用法：node scripts/verify/run.mjs [--no-build]
 */
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const desktop = join(root, 'apps/desktop')
const tmp = join(process.env.TEMP ?? '/tmp', 'mc-verify')
/**
 * 打出来的 cjs 必须放在应用目录内：
 * better-sqlite3 是原生模块（external），只有从 apps/desktop 往下才能解析到。
 */
const buildDir = join(desktop, '.verify-tmp')
const userData = join(tmp, 'userData')
const shots = join(tmp, 'shots')
const projectDir = join(tmp, 'project')
const PORT = '9240'
const timeoutMs = 180_000
const skipBuild = process.argv.includes('--no-build')
/** 失败时想留现场看截图，加 --keep 就不清理临时目录 */
const keepTemporary = process.argv.includes('--keep')
const isWindows = process.platform === 'win32'

const requireFromDesktop = createRequire(join(desktop, 'package.json'))
const electronPath = requireFromDesktop('electron')
// esbuild 是 vite 的依赖，不在项目直接依赖里，因此从 vite 的位置解析
const esbuild = createRequire(requireFromDesktop.resolve('vite'))('esbuild')

const stages = []

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: isWindows,
    timeout: timeoutMs,
    ...options
  })

  if (result.error) console.error(`命令出错：${result.error.message}`)
  return result.status === 0
}

/** 把某个 TS 入口打成 cjs，交给 Electron 运行 */
async function bundle(entry, outfile) {
  await esbuild.build({
    entryPoints: [join(root, entry)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron', 'better-sqlite3'],
    alias: {
      '@mini-coding/shared': join(root, 'packages/shared/src/index.ts'),
      '@mini-coding/agent-core': join(root, 'packages/agent-core/src/index.ts'),
      '@mini-coding/llm': join(root, 'packages/llm/src/index.ts')
    },
    outfile,
    logLevel: 'warning'
  })
}

function stop(child) {
  if (!child || child.killed) return

  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }

  child.kill('SIGTERM')
}

async function stage(name, action) {
  console.log(`\n=== ${name} ===`)
  let ok = false

  try {
    ok = await action()
  } catch (error) {
    console.error(`阶段出错：${error instanceof Error ? error.message : String(error)}`)
  }

  stages.push({ name, ok })
  return ok
}

rmSync(tmp, { recursive: true, force: true })
rmSync(buildDir, { recursive: true, force: true })
for (const dir of [tmp, buildDir, userData, shots, projectDir]) mkdirSync(dir, { recursive: true })

await stage('构建产物', () => {
  if (skipBuild) {
    console.log('跳过构建')
    return true
  }

  return run('pnpm', ['--filter', '@mini-coding/desktop', 'build'])
})

await stage('主进程套件', async () => {
  const outfile = join(buildDir, 'headless.cjs')
  await bundle('scripts/verify/headless.ts', outfile)

  // 插件宿主是按 __dirname 找的，打成 cjs 之后要与脚本放在一起
  const host = join(desktop, 'out/main/pluginHost.js')
  if (existsSync(host)) copyFileSync(host, join(buildDir, 'pluginHost.js'))

  return run(electronPath, [outfile])
})

await stage('界面套件', async () => {
  const outfile = join(buildDir, 'seed.cjs')
  await bundle('scripts/verify/seed.ts', outfile)

  const seeded = run(electronPath, [outfile], {
    env: { ...process.env, VERIFY_USER_DATA: userData, VERIFY_PROJECT: projectDir }
  })
  if (!seeded) return false

  const app = spawn(
    electronPath,
    [
      join(desktop, 'out/main/index.js'),
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${userData}`
    ],
    { stdio: 'ignore' }
  )

  try {
    return run('node', ['scripts/verify/ui.mjs', shots, PORT])
  } finally {
    stop(app)
  }
})

// 留一点时间让进程把手上的文件放掉
await new Promise((done) => setTimeout(done, 500))

if (keepTemporary) {
  console.log(`\n保留临时目录：${tmp}`)
} else {
  rmSync(tmp, { recursive: true, force: true })
  rmSync(buildDir, { recursive: true, force: true })
}

console.log('\n=== 汇总 ===')
for (const item of stages) {
  console.log(`${item.ok ? '✓' : '✗'} ${item.name}`)
}

const failed = stages.filter((item) => !item.ok)
console.log(failed.length === 0 ? '\n全部通过' : `\n${failed.length} 个阶段失败`)
process.exit(failed.length === 0 ? 0 : 1)

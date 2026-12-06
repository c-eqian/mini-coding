import { access, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, shell } from 'electron'
import type { PluginView } from '@mini-coding/shared'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { EXAMPLE_PLUGINS } from './examplePlugins'
import { listPluginStates, refreshPlugins } from './pluginRuntime'

/** 已停用插件的标识列表；存「停用」而不是「启用」，新插件默认就是可用的 */
const DISABLED_KEY = 'plugins.disabled'

/** 示例插件只在首次运行时落盘一次 */
const SEEDED_KEY = 'plugins.seeded'

/** 示例的版本号：新增示例时递增，已有安装会补上缺的那几个 */
const EXAMPLES_VERSION = 3
const EXAMPLES_VERSION_KEY = 'plugins.examples-version'

/** 插件是本地代码，体积上给一个上限，避免误选大文件 */
const MAX_PLUGIN_BYTES = 2 * 1024 * 1024

/** 全局插件目录，位于应用数据目录下 */
export function pluginDirectory(): string {
  return join(app.getPath('userData'), 'plugins')
}

function disabledIds(): Set<string> {
  const stored = readPreference<string[]>(DISABLED_KEY)
  return new Set(Array.isArray(stored) ? stored : [])
}

function pluginIdOf(fileName: string): string {
  return fileName.replace(/\.(cjs|js)$/, '')
}

/** 扫描插件目录里的单文件插件 */
async function pluginFiles(): Promise<{ id: string; path: string }[]> {
  const entries = await readdir(pluginDirectory()).catch(() => [] as string[])

  return entries
    .filter((name) => name.endsWith('.js') || name.endsWith('.cjs'))
    .map((name) => ({ id: pluginIdOf(name), path: join(pluginDirectory(), name) }))
    .sort((left, right) => left.id.localeCompare(right.id))
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/** 内置插件的标识，用来在列表里标出「内置」；复用同一套文件名 → 标识的规则 */
const BUILTIN_PLUGIN_IDS = new Set(EXAMPLE_PLUGINS.map((plugin) => pluginIdOf(plugin.fileName)))

/** 只写缺失的内置插件；已存在的（用户可能改过）不动，返回补回的数量 */
export async function restoreBuiltinPlugins(): Promise<number> {
  await mkdir(pluginDirectory(), { recursive: true })

  let restored = 0

  for (const plugin of EXAMPLE_PLUGINS) {
    const file = join(pluginDirectory(), plugin.fileName)
    if (await fileExists(file)) continue

    await writeFile(file, plugin.content, 'utf8')
    restored += 1
  }

  return restored
}

/** 首次运行时写全部内置插件；升级时只补缺失的 */
async function ensureExamplePlugins(): Promise<void> {
  const seeded = readPreference<boolean>(SEEDED_KEY) === true
  const version = readPreference<number>(EXAMPLES_VERSION_KEY) ?? 0
  if (seeded && version >= EXAMPLES_VERSION) return

  await restoreBuiltinPlugins()
  writePreference(SEEDED_KEY, true)
  writePreference(EXAMPLES_VERSION_KEY, EXAMPLES_VERSION)
}

export async function listPlugins(): Promise<PluginView[]> {
  await ensureExamplePlugins()

  const disabled = disabledIds()
  const files = await pluginFiles()

  await refreshPlugins(
    files.map((file) => ({ id: file.id, path: file.path, enabled: !disabled.has(file.id) }))
  )

  // 内置的排在前面，其余按标识排
  return listPluginStates()
    .map((state) => ({
      id: state.id,
      name: state.name,
      version: state.version,
      description: state.description,
      path: state.path,
      builtin: BUILTIN_PLUGIN_IDS.has(state.id),
      enabled: state.enabled,
      tools: state.tools,
      commands: state.commands,
      error: state.error,
      logs: state.logs
    }))
    .sort((left, right) => {
      if (left.builtin !== right.builtin) return left.builtin ? -1 : 1
      return left.id.localeCompare(right.id)
    })
}

/** 只写偏好；实际生效发生在下一次 listPlugins 的刷新里 */
export function setPluginEnabled(id: string, enabled: boolean): void {
  const disabled = disabledIds()

  if (enabled) disabled.delete(id)
  else disabled.add(id)

  writePreference(DISABLED_KEY, [...disabled])
}

async function findPluginFile(id: string): Promise<{ id: string; path: string } | null> {
  const files = await pluginFiles()
  return files.find((file) => file.id === id) ?? null
}

/** 把选中的单文件插件复制进插件目录，导入后默认启用 */
export async function importPlugin(sourcePath: string): Promise<PluginView> {
  if (!sourcePath.endsWith('.js') && !sourcePath.endsWith('.cjs')) {
    throw new Error('只支持 .js 或 .cjs 的单文件插件')
  }

  const info = await stat(sourcePath).catch(() => null)
  if (!info?.isFile()) throw new Error('请选择一个插件文件')
  if (info.size > MAX_PLUGIN_BYTES) {
    throw new Error(`插件文件过大（${Math.round(info.size / 1024)} KB），上限 2 MB`)
  }

  const fileName = basename(sourcePath)
  const id = pluginIdOf(fileName)

  await mkdir(pluginDirectory(), { recursive: true })
  await cp(sourcePath, join(pluginDirectory(), fileName))

  // 之前停用过同名插件时，导入视为重新启用
  const disabled = disabledIds()
  disabled.delete(id)
  writePreference(DISABLED_KEY, [...disabled])

  const plugins = await listPlugins()
  const imported = plugins.find((plugin) => plugin.id === id)
  if (!imported) throw new Error('导入后未能读取到插件')

  return imported
}

export async function removePlugin(id: string): Promise<void> {
  const file = await findPluginFile(id)
  if (!file) throw new Error('插件不存在')

  await rm(file.path, { force: true })

  const disabled = disabledIds()
  disabled.delete(id)
  writePreference(DISABLED_KEY, [...disabled])
}

/** 在系统文件管理器里定位插件文件 */
export async function revealPlugin(id: string): Promise<void> {
  const file = await findPluginFile(id)
  if (!file) throw new Error('插件不存在')

  shell.showItemInFolder(file.path)
}

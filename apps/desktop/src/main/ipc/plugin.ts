import { dialog } from 'electron'
import {
  IpcChannels,
  pluginIdInputSchema,
  runPluginCommandInputSchema,
  setPluginEnabledInputSchema
} from '@mini-coding/shared'
import {
  importPlugin,
  listPlugins,
  removePlugin,
  restoreBuiltinPlugins,
  revealPlugin,
  setPluginEnabled
} from '../services/pluginService'
import { runPluginCommand } from '../services/pluginRuntime'
import { handle } from './handle'

/** 注册插件相关的 IPC 处理器 */
export function registerPluginIpc(): void {
  handle(IpcChannels.pluginList, () => listPlugins())

  handle(IpcChannels.pluginImport, async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择插件文件',
      filters: [{ name: '插件', extensions: ['js', 'cjs'] }],
      properties: ['openFile']
    })

    const [file] = picked.filePaths
    if (picked.canceled || !file) return null

    try {
      return { ok: true, plugin: await importPlugin(file) }
    } catch (error) {
      // 选错文件属于预期内的情况，交回渲染进程展示
      return {
        ok: false,
        plugin: null,
        message: error instanceof Error ? error.message : String(error)
      }
    }
  })

  handle(IpcChannels.pluginRemove, (request) => removePlugin(pluginIdInputSchema.parse(request).id))

  handle(IpcChannels.pluginSetEnabled, (request) => {
    const payload = setPluginEnabledInputSchema.parse(request)
    setPluginEnabled(payload.id, payload.enabled)
  })

  handle(IpcChannels.pluginReveal, (request) => revealPlugin(pluginIdInputSchema.parse(request).id))

  handle(IpcChannels.pluginRunCommand, (request) => {
    const payload = runPluginCommandInputSchema.parse(request)
    return runPluginCommand(payload.name, payload.args, payload.projectPath ?? null)
  })

  // 补回被删掉的内置插件；用户改过的不会被动
  handle(IpcChannels.pluginRestoreBuiltin, () => restoreBuiltinPlugins())
}

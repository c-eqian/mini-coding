import {
  agentAbortInputSchema,
  agentRunInputSchema,
  attachmentReadInputSchema,
  attachmentSaveBytesInputSchema,
  attachmentSaveInputSchema,
  choiceRespondInputSchema,
  editPreviewSettingSchema,
  IpcChannels,
  mcpSettingsSchema,
  permissionRespondInputSchema,
  permissionSettingSchema,
  webToolsSettingSchema
} from '@mini-coding/shared'
import { abortAgentRun, startAgentRun } from '../services/agentService'
import { readAttachmentDataUrl, saveAttachment, saveAttachmentBytes } from '../services/attachmentService'
import { getMcpSettings, reloadMcpServers, saveMcpSettings } from '../services/mcpService'
import {
  getEditPreviewSetting,
  saveEditPreviewSetting
} from '../services/editPreviewService'
import { getWebToolsSetting, saveWebToolsSetting } from '../services/webService'
import {
  getPermissionSetting,
  resolvePermission,
  savePermissionSetting
} from '../services/permissionService'
import { resolveChoice } from '../services/choiceService'
import { handle } from './handle'

/** 注册 Agent 相关的 IPC 处理器 */
export function registerAgentIpc(): void {
  handle(IpcChannels.agentRun, (request, event) => {
    const input = agentRunInputSchema.parse(request)
    const sender = event.sender

    // 事件只推给发起请求的那个窗口
    const runId = startAgentRun(input, {
      onStream: (streamEvent) => {
        if (sender.isDestroyed()) return
        sender.send(IpcChannels.agentEvent, streamEvent)
      },
      onPermission: (permissionRequest) => {
        if (sender.isDestroyed()) return
        sender.send(IpcChannels.permissionRequest, permissionRequest)
      },
      onChoice: (choiceRequest) => {
        if (sender.isDestroyed()) return
        sender.send(IpcChannels.choiceRequest, choiceRequest)
      }
    })

    return { runId }
  })

  // 返回真的中止了几轮：0 表示那一轮早就结束了，界面据此把残留的生成状态收掉
  handle(IpcChannels.agentAbort, (request) => abortAgentRun(agentAbortInputSchema.parse(request)))

  handle(IpcChannels.permissionRespond, async (request) => {
    const input = permissionRespondInputSchema.parse(request)
    // 部分接受时这里会把改动写盘，所以要等它完成再回给渲染进程
    await resolvePermission(input)
  })

  handle(IpcChannels.choiceRespond, (request) => {
    const input = choiceRespondInputSchema.parse(request)
    resolveChoice(input)
  })

  handle(IpcChannels.editPreviewGet, () => getEditPreviewSetting())

  handle(IpcChannels.editPreviewSave, (request) => saveEditPreviewSetting(editPreviewSettingSchema.parse(request)))

  handle(IpcChannels.permissionGet, () => getPermissionSetting())

  handle(IpcChannels.permissionSave, (request) =>
    savePermissionSetting(permissionSettingSchema.parse(request))
  )

  handle(IpcChannels.webGet, () => getWebToolsSetting())

  handle(IpcChannels.webSave, (request) => saveWebToolsSetting(webToolsSettingSchema.parse(request)))

  handle(IpcChannels.attachmentSave, async (request) => {
    const input = attachmentSaveInputSchema.parse(request)
    const ref = await saveAttachment(input.sessionId, input.path)

    return { ref, markdown: `![图片](${ref})` }
  })

  // 粘贴入口：图片从剪贴板来，没有文件路径，只能按字节写盘
  handle(IpcChannels.attachmentSaveBytes, async (request) => {
    const input = attachmentSaveBytesInputSchema.parse(request)
    const ref = await saveAttachmentBytes(input.sessionId, input.bytes, input.mimeType)

    return { ref, markdown: `![图片](${ref})` }
  })

  // 消息里的图片引用转成可显示的地址；读不到就给 null，界面按缺图处理
  handle(IpcChannels.attachmentRead, async (request) => {
    const input = attachmentReadInputSchema.parse(request)
    return readAttachmentDataUrl(input.ref)
  })

  handle(IpcChannels.mcpGet, () => getMcpSettings())

  // 保存后立刻重连，界面上看到的状态就是真实状态
  handle(IpcChannels.mcpSave, async (request) => {
    saveMcpSettings(mcpSettingsSchema.parse(request))
    return reloadMcpServers()
  })

  handle(IpcChannels.mcpReload, () => reloadMcpServers())
}

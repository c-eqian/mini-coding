import { IpcChannels, listMessageInputSchema } from '@mini-coding/shared'
import { appendMessage, listMessages } from '../storage/messageRepository'
import { handle } from './handle'

/** 注册消息相关的 IPC 处理器 */
export function registerMessageIpc(): void {
  handle(IpcChannels.messageList, (request) =>
    listMessages(listMessageInputSchema.parse(request).sessionId)
  )

  handle(IpcChannels.messageAppend, (request) => appendMessage(request))
}

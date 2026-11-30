import {
  workspaceListInputSchema,
  workspaceSearchInputSchema,
  IpcChannels
} from '@mini-coding/shared'
import {
  listWorkspaceEntries,
  searchWorkspaceEntries
} from '../services/workspaceService'
import { handle } from './handle'

/** 注册工作区文件索引相关的 IPC 处理器 */
export function registerWorkspaceIpc(): void {
  handle(IpcChannels.workspaceSearchEntries, async (request) => {
    const payload = workspaceSearchInputSchema.parse(request)
    return searchWorkspaceEntries(payload)
  })

  handle(IpcChannels.workspaceListEntries, async (request) => {
    const payload = workspaceListInputSchema.parse(request)
    return listWorkspaceEntries(payload)
  })
}

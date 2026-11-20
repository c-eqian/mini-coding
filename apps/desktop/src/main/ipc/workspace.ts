import { workspaceSearchInputSchema, IpcChannels } from '@mini-coding/shared'
import { searchWorkspaceFiles } from '../services/workspaceService'
import { handle } from './handle'

/** 注册工作区文件索引相关的 IPC 处理器 */
export function registerWorkspaceIpc(): void {
  handle(IpcChannels.workspaceSearchFiles, async (request) => {
    const payload = workspaceSearchInputSchema.parse(request)
    return searchWorkspaceFiles(payload)
  })
}

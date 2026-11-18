import {
  IpcChannels,
  gitCommitInputSchema,
  gitDiffInputSchema,
  gitPathListInputSchema,
  gitStatusInputSchema,
  gitSyncInputSchema
} from '@mini-coding/shared'
import {
  commitChanges,
  discardChanges,
  getFileDiff,
  getGitStatus,
  stageFiles,
  syncRepository,
  unstageFiles
} from '../services/gitService'
import { handle } from './handle'

/** 注册 git 相关的 IPC 处理器 */
export function registerGitIpc(): void {
  handle(IpcChannels.gitStatus, (request) =>
    getGitStatus(gitStatusInputSchema.parse(request).projectPath)
  )

  handle(IpcChannels.gitStage, (request) => {
    const payload = gitPathListInputSchema.parse(request)
    return stageFiles(payload.projectPath, payload.paths)
  })

  handle(IpcChannels.gitUnstage, (request) => {
    const payload = gitPathListInputSchema.parse(request)
    return unstageFiles(payload.projectPath, payload.paths)
  })

  handle(IpcChannels.gitDiff, (request) => getFileDiff(gitDiffInputSchema.parse(request)))

  handle(IpcChannels.gitCommit, (request) => commitChanges(gitCommitInputSchema.parse(request)))

  handle(IpcChannels.gitDiscard, (request) => {
    const payload = gitPathListInputSchema.parse(request)
    return discardChanges(payload.projectPath, payload.paths)
  })

  handle(IpcChannels.gitSync, (request) => syncRepository(gitSyncInputSchema.parse(request)))
}

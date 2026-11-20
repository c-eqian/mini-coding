import { registerAgentIpc } from './agent'
import { registerAppIpc } from './app'
import { registerAppearanceIpc } from './appearance'
import { registerCompactionIpc } from './compaction'
import { registerContextIpc } from './context'
import { registerFileIpc } from './file'
import { registerGitIpc } from './git'
import { registerMemoryIpc } from './memory'
import { registerMessageIpc } from './message'
import { registerModelConfigIpc } from './modelConfig'
import { registerPluginIpc } from './plugin'
import { registerProjectIpc } from './project'
import { registerQuickIpc } from './quick'
import { registerSessionIpc } from './session'
import { registerSkillIpc } from './skill'
import { registerSnapshotIpc } from './snapshot'
import { registerThemeIpc } from './theme'
import { registerUpdateIpc } from './update'
import { registerUsageIpc } from './usage'
import { registerWindowIpc } from './window'
import { registerWorkspaceIpc } from './workspace'

/** 统一注册全部 IPC 处理器，应用启动时调用一次 */
export function registerIpcHandlers(): void {
  registerWindowIpc()
  registerAgentIpc()
  registerProjectIpc()
  registerSessionIpc()
  registerMessageIpc()
  registerFileIpc()
  registerModelConfigIpc()
  registerThemeIpc()
  registerAppearanceIpc()
  registerSkillIpc()
  registerPluginIpc()
  registerGitIpc()
  registerCompactionIpc()
  registerContextIpc()
  registerMemoryIpc()
  registerUsageIpc()
  registerQuickIpc()
  registerAppIpc()
  registerWorkspaceIpc()
  registerSnapshotIpc()
  registerUpdateIpc()
}

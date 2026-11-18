import { basename } from 'node:path'
import { dialog } from 'electron'
import { createProjectInputSchema, idInputSchema, IpcChannels } from '@mini-coding/shared'
import {
  createProject,
  findProjectByPath,
  listProjects,
  removeProject
} from '../storage/projectRepository'
import { getMainWindow } from '../window'
import { handle } from './handle'

/** 注册项目相关的 IPC 处理器 */
export function registerProjectIpc(): void {
  handle(IpcChannels.projectList, () => listProjects())

  // 目录只能由主进程弹出系统选择框来挑
  handle(IpcChannels.projectPick, async () => {
    const window = getMainWindow()
    const result = window
      ? await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })

    if (result.canceled || result.filePaths.length === 0) return null

    const path = result.filePaths[0]
    return { path, name: basename(path) }
  })

  handle(IpcChannels.projectCreate, (request) => {
    const input = createProjectInputSchema.parse(request)

    // 同一个目录重复添加时直接复用已有的项目
    const existing = findProjectByPath(input.path)
    if (existing) return existing

    return createProject(input)
  })

  handle(IpcChannels.projectRemove, (request) => {
    removeProject(idInputSchema.parse(request).id)
  })
}

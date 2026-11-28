import type { ToolDefinition } from '../types'
import { editFileTool } from './editFile'
import { grepTool } from './grep'
import { listDirTool } from './listDir'
import { readFileTool } from './readFile'
import { proposePlansTool } from './proposePlans'
import { runCommandTool } from './runCommand'
import { SHELL_TOOLS } from './shellTools'
import { TASK_TOOLS } from './taskTools'
import { WEB_TOOLS } from './webTools'
import { writeFileTool } from './writeFile'

export { applyTextEdit } from './editFile'

/** 一期内置工具集合 */
export const BUILTIN_TOOLS: ToolDefinition[] = [
  readFileTool,
  listDirTool,
  grepTool,
  writeFileTool,
  editFileTool,
  runCommandTool,
  ...SHELL_TOOLS,
  ...WEB_TOOLS,
  ...TASK_TOOLS,
  proposePlansTool
]

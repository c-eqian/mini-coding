import { BUILTIN_TOOLS, createToolRegistry, estimateTokens } from '@mini-coding/agent-core'
import { getPluginToolDefinitions } from './pluginRuntime'

/**
 * 估算随请求一起发给模型的工具 schema 占用。
 * 这部分内容每轮都会发送，但不在系统提示与历史消息里，单列出来用量才算得准。
 */
export function estimateToolSchemaTokens(): number {
  const registry = createToolRegistry([...BUILTIN_TOOLS, ...getPluginToolDefinitions()])
  return estimateTokens(JSON.stringify(registry.specs))
}

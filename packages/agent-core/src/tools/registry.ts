import { zodToJsonSchema } from 'zod-to-json-schema'
import type { ToolSpec } from '@mini-coding/llm'
import type { ToolDefinition } from './types'

export interface ToolRegistry {
  /** 交给模型的工具定义 */
  specs: ToolSpec[]
  get: (name: string) => ToolDefinition | undefined
}

export function createToolRegistry(definitions: ToolDefinition[]): ToolRegistry {
  const byName = new Map(definitions.map((definition) => [definition.name, definition]))

  const specs = definitions.map((definition) => {
    const parameters = zodToJsonSchema(definition.parameters, {
      target: 'jsonSchema7',
      $refStrategy: 'none'
    }) as Record<string, unknown>

    // 部分供应商不接受 $schema 字段
    delete parameters.$schema

    return {
      name: definition.name,
      description: definition.description,
      parameters
    }
  })

  return { specs, get: (name) => byName.get(name) }
}

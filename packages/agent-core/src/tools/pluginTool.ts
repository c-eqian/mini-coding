import { z } from 'zod'
import type { PluginTool } from '@mini-coding/shared'

/**
 * 把插件声明的参数 DSL 转成 zod 校验。
 * 插件因此不必自带 zod，跨进程传输的也只是一份普通对象。
 */
export function createPluginParameterSchema(
  parameters: PluginTool['parameters']
): z.ZodTypeAny {
  const shape: Record<string, z.ZodTypeAny> = {}

  for (const [name, parameter] of Object.entries(parameters)) {
    const base =
      parameter.type === 'number'
        ? z.number()
        : parameter.type === 'boolean'
          ? z.boolean()
          : z.string()

    shape[name] = parameter.required ? base : base.optional()
  }

  return z.object(shape)
}

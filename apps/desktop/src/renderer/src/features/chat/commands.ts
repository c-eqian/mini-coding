import type { PluginView, SkillView } from '@mini-coding/shared'
import { useChatStore } from '@renderer/stores/chat'
import { useModelConfigStore } from '@renderer/stores/modelConfig'
import { usePluginStore } from '@renderer/stores/plugin'
import { useProjectStore } from '@renderer/stores/project'

export interface SlashCommandResult {
  ok: boolean
  /** 在输入框上方短暂显示的提示 */
  message?: string
}

export interface SlashCommand {
  name: string
  description: string
  /** 需要参数时给出用法提示；有值表示回车后先补参数再执行 */
  usage?: string
  run: (args: string) => SlashCommandResult | Promise<SlashCommandResult>
}

/**
 * `/` 命令面板的命令表。
 * 二期接入更多能力（上下文压缩、模型市场等）时在这里继续注册即可。
 */
export const SLASH_COMMANDS: SlashCommand[] = [
  {
    name: 'new',
    description: '新建一个会话',
    run: async () => {
      await useProjectStore.getState().startSession()
      return { ok: true }
    }
  },
  {
    name: 'open',
    description: '把本地目录添加为项目',
    run: async () => {
      await useProjectStore.getState().createProject()
      return { ok: true }
    }
  },
  {
    name: 'model',
    description: '切换到指定模型',
    usage: '/model <模型名称>',
    run: async (args) => {
      const keyword = args.trim().toLowerCase()
      if (!keyword) return { ok: false, message: '用法：/model <模型名称>' }

      const configs = useModelConfigStore.getState().configs
      const entries = configs.flatMap((config) =>
        config.models.map((name) => ({ configId: config.id, label: config.label, name }))
      )

      // 先精确匹配「显示名称/模型」或模型标识，再退回模糊匹配
      const target =
        entries.find(
          (entry) =>
            `${entry.label}/${entry.name}`.toLowerCase() === keyword ||
            entry.name.toLowerCase() === keyword
        ) ??
        entries.find((entry) => entry.name.toLowerCase().includes(keyword)) ??
        entries.find((entry) => entry.label.toLowerCase().includes(keyword))

      if (!target) return { ok: false, message: `没有找到匹配的模型：${args.trim()}` }

      await useChatStore.getState().setModel(target.configId, target.name)
      return { ok: true, message: `已切换到 ${target.name}` }
    }
  },
  {
    name: 'compact',
    description: '把较早的对话压缩成摘要，保留最近几轮',
    run: async () => {
      const sessionId = useChatStore.getState().sessionId
      if (!sessionId) return { ok: false, message: '先开始一轮对话再压缩' }

      const result = await window.api.compaction.run(sessionId)
      if (!result.compacted) {
        return { ok: false, message: result.reason ?? '这次没有需要压缩的内容' }
      }

      return {
        ok: true,
        message: `已把 ${result.compressedCount} 条消息压成摘要，之后的对话会带上它`
      }
    }
  }
]

/**
 * `/` 面板里的一行：内置命令、可用技能，或插件注册的命令。
 * 技能只影响本轮生成，命令都是立即执行。
 */
export type SlashEntry =
  | {
      kind: 'command'
      key: string
      name: string
      description: string
      usage?: string
      command: SlashCommand
    }
  | { kind: 'skill'; key: string; name: string; description: string; skill: SkillView }
  | {
      kind: 'plugin-command'
      key: string
      name: string
      description: string
      pluginCommand: PluginCommandEntry
    }

/** 面板与执行时需要的插件命令信息 */
export interface PluginCommandEntry {
  name: string
  description: string
  plugin: string
}

/** 把已启用插件注册的命令整理成面板条目 */
export function pluginCommandEntries(plugins: PluginView[]): PluginCommandEntry[] {
  return plugins
    .filter((plugin) => plugin.enabled)
    .flatMap((plugin) =>
      plugin.commands.map((command) => ({
        name: command.name,
        description: command.description,
        plugin: plugin.name
      }))
    )
}

function matchesSkill(skill: SkillView, keyword: string): boolean {
  if (!keyword) return true

  return (
    skill.name.toLowerCase().includes(keyword) ||
    skill.description.toLowerCase().includes(keyword) ||
    skill.triggers.some((trigger) => trigger.toLowerCase().includes(keyword))
  )
}

/** 按已输入的前缀整理面板内容：内置命令、技能，最后是插件命令 */
export function filterEntries(
  query: string,
  skills: SkillView[],
  pluginCommands: PluginCommandEntry[]
): SlashEntry[] {
  const keyword = query.trim().toLowerCase()

  const commands: SlashEntry[] = SLASH_COMMANDS.filter(
    (command) => !keyword || command.name.startsWith(keyword)
  ).map((command) => ({
    kind: 'command',
    key: `command:${command.name}`,
    name: `/${command.name}`,
    description: command.description,
    usage: command.usage,
    command
  }))

  const matchedSkills: SlashEntry[] = skills
    .filter((skill) => matchesSkill(skill, keyword))
    .map((skill) => ({
      kind: 'skill',
      key: `skill:${skill.id}`,
      name: skill.name,
      description: skill.description || '未填写说明',
      skill
    }))

  const matchedPlugins: SlashEntry[] = pluginCommands
    .filter(
      (command) =>
        !keyword ||
        command.name.toLowerCase().includes(keyword) ||
        command.description.toLowerCase().includes(keyword)
    )
    .map((command) => ({
      kind: 'plugin-command',
      key: `plugin-command:${command.name}`,
      name: `/${command.name}`,
      description: command.description,
      pluginCommand: command
    }))

  return [...commands, ...matchedSkills, ...matchedPlugins]
}

/** 执行插件注册的命令，读写范围限定在当前项目内 */
export async function runPluginCommand(name: string, args: string): Promise<SlashCommandResult> {
  const projectState = useProjectStore.getState()
  const projectPath =
    projectState.projects.find((item) => item.id === projectState.activeProjectId)?.path ?? null

  const result = await window.api.plugin.runCommand({ name, args, projectPath })
  return { ok: result.ok, message: result.message }
}

/** 解析并执行一条 `/` 输入 */
export async function runSlashCommand(input: string): Promise<SlashCommandResult> {
  const [rawName, ...rest] = input.trim().slice(1).split(/\s+/)

  const command = SLASH_COMMANDS.find((item) => item.name === rawName)
  if (command) return command.run(rest.join(' '))

  // 插件命令由主进程转发给插件宿主执行
  const plugins = pluginCommandEntries(usePluginStore.getState().plugins)
  if (plugins.some((item) => item.name === rawName)) {
    return runPluginCommand(rawName, rest.join(' '))
  }

  return { ok: false, message: `未知命令：/${rawName}` }
}

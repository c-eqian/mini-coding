export interface SystemPromptSkill {
  name: string
  /** SKILL.md 去掉 frontmatter 之后的正文 */
  instructions: string
}

export interface SystemPromptContext {
  /** 当前项目名称 */
  projectName?: string
  /** 当前项目根目录，模型据此理解相对路径 */
  projectPath?: string
  /** 本轮启用的技能，正文会拼进提示末尾 */
  skills?: SystemPromptSkill[]
  /** 更早对话的压缩摘要 */
  summary?: string | null
  /** 项目记忆里沉淀下来的条目 */
  memory?: string[]
}

const BASE_PROMPT = [
  '你是 mini-coding 里的编码助手，帮助用户理解与修改本地代码。',
  '回答保持简洁、直接，优先给出可执行的结论。',
  '涉及代码时使用 Markdown 代码块，并注明语言。'
].join('\n')

/**
 * 依据当前所在的项目、历史摘要、项目记忆与本轮技能构造系统提示。
 * 顺序上先交代背景（摘要、记忆）再交代本轮要求（技能），模型更不容易混淆优先级。
 */
export function buildSystemPrompt(context: SystemPromptContext = {}): string {
  const lines = [BASE_PROMPT]

  if (context.projectPath) {
    lines.push('')
    lines.push(`当前项目：${context.projectName ?? '未命名'}`)
    lines.push(`项目根目录：${context.projectPath}`)
    lines.push('回答中涉及文件路径时，使用相对该目录的路径。')
  }

  if (context.summary && context.summary.trim()) {
    lines.push('')
    lines.push('# 更早对话的摘要')
    lines.push('以下是本轮之前对话的压缩摘要，作为背景信息使用：')
    lines.push(context.summary.trim())
  }

  if (context.memory && context.memory.length > 0) {
    lines.push('')
    lines.push('# 项目记忆')
    lines.push('以下是这个项目里已经确认过的约定，请一并遵守：')
    for (const entry of context.memory) {
      lines.push(`- ${entry}`)
    }
  }

  if (context.skills && context.skills.length > 0) {
    lines.push('')
    lines.push('# 本轮技能')
    lines.push('用户为本轮启用了下列技能，请按其中的说明完成工作：')

    for (const skill of context.skills) {
      lines.push('')
      lines.push(`## ${skill.name}`)
      lines.push(skill.instructions)
    }
  }

  return lines.join('\n')
}

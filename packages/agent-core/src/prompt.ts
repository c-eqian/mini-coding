export interface SystemPromptSkill {
  name: string
  /** SKILL.md 去掉 frontmatter 之后的正文 */
  instructions: string
}

/** 本轮 @ 引用的文件；正文由宿主读好后传入 */
export interface SystemPromptFile {
  /** 相对项目根的路径 */
  path: string
  /** 带行号的正文 */
  content: string
}

export interface SystemPromptContext {
  /** 当前项目名称 */
  projectName?: string
  /** 当前项目根目录，模型据此理解相对路径 */
  projectPath?: string
  /** 本轮启用的技能，正文会拼进提示末尾 */
  skills?: SystemPromptSkill[]
  /** 会话最初的任务定义，压缩后用来锚定整体目标 */
  task?: string | null
  /** 更早对话的压缩摘要 */
  summary?: string | null
  /** 项目记忆里沉淀下来的条目 */
  memory?: string[]
  /** 本轮 @ 引用的文件正文 */
  files?: SystemPromptFile[]
}

const BASE_PROMPT = [
  '你是 mini-coding 里的编码助手，帮助用户理解与修改本地代码。',
  '回答保持简洁、直接，优先给出可执行的结论。',
  '涉及代码时使用 Markdown 代码块，并注明语言。'
].join('\n')

/** 系统提示的分块标识，用于统计各部分占用 */
export type SystemPromptPartId =
  | 'base'
  | 'project'
  | 'task'
  | 'summary'
  | 'memory'
  | 'skills'
  | 'files'

export interface SystemPromptPart {
  id: SystemPromptPartId
  /** 含与上一块之间的空行分隔符，直接拼接即为完整提示 */
  text: string
}

/**
 * 按块构造系统提示。
 * 拆块是为了让上下文用量能给出分项；拼接顺序上先交代背景（摘要、记忆）再交代本轮要求（技能、引用文件），
 * 模型更不容易混淆优先级，而每轮都会变的引用文件排在最后，尽量不动前面的缓存前缀。
 */
export function buildSystemPromptParts(context: SystemPromptContext = {}): SystemPromptPart[] {
  const parts: SystemPromptPart[] = [{ id: 'base', text: BASE_PROMPT }]

  if (context.projectPath) {
    const lines = [
      `当前项目：${context.projectName ?? '未命名'}`,
      `项目根目录：${context.projectPath}`,
      '回答中涉及文件路径时，使用相对该目录的路径。'
    ]
    parts.push({ id: 'project', text: `\n${lines.join('\n')}` })
  }

  if (context.task && context.task.trim()) {
    const lines = [
      '# 初始任务',
      '以下是本次会话最开始的任务定义（原文），作为整体目标的锚点，后续工作不要偏离它：',
      context.task.trim()
    ]
    parts.push({ id: 'task', text: `\n${lines.join('\n')}` })
  }

  if (context.summary && context.summary.trim()) {
    const lines = [
      '# 更早对话的摘要',
      '以下是本轮之前对话的压缩摘要，作为背景信息使用：',
      context.summary.trim()
    ]
    parts.push({ id: 'summary', text: `\n${lines.join('\n')}` })
  }

  if (context.memory && context.memory.length > 0) {
    const lines = ['# 项目记忆', '以下是这个项目里已经确认过的约定，请一并遵守：']
    for (const entry of context.memory) {
      lines.push(`- ${entry}`)
    }
    parts.push({ id: 'memory', text: `\n${lines.join('\n')}` })
  }

  if (context.skills && context.skills.length > 0) {
    const lines = ['# 本轮技能', '用户为本轮启用了下列技能，请按其中的说明完成工作：']

    for (const skill of context.skills) {
      lines.push('')
      lines.push(`## ${skill.name}`)
      lines.push(skill.instructions)
    }

    parts.push({ id: 'skills', text: `\n${lines.join('\n')}` })
  }

  // 引用的文件摆在最后：它每轮都可能变，放前面会把稳定的缓存前缀顶掉
  if (context.files && context.files.length > 0) {
    const lines = ['# 本轮引用的文件', '用户在本轮消息里 @ 了下列文件，正文如下（带行号）：']

    for (const file of context.files) {
      lines.push('')
      lines.push(`## ${file.path}`)
      lines.push(file.content)
    }

    parts.push({ id: 'files', text: `\n${lines.join('\n')}` })
  }

  return parts
}

/**
 * 依据当前所在的项目、历史摘要、项目记忆与本轮技能构造系统提示。
 */
export function buildSystemPrompt(context: SystemPromptContext = {}): string {
  return buildSystemPromptParts(context)
    .map((part) => part.text)
    .join('')
}

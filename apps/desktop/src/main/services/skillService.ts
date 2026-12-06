import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { app, shell } from 'electron'
import { parse as parseYaml } from 'yaml'
import type {
  SetSkillEnabledInput,
  SkillIdInput,
  SkillListInput,
  SkillSource,
  SkillView
} from '@mini-coding/shared'
import type { SystemPromptSkill } from '@mini-coding/agent-core'
import { readPreference, writePreference } from '../storage/preferencesRepository'
import { extractZip } from './zipArchive'
import { EXAMPLE_SKILLS } from './exampleSkills'

/** 技能说明文件的固定名字 */
const SKILL_FILE = 'SKILL.md'

/** 已停用技能的标识列表；存「停用」而不是「启用」，新技能默认就是可用的 */
const DISABLED_KEY = 'skills.disabled'

/** 示例技能只在首次运行时落盘一次 */
const SEEDED_KEY = 'skills.seeded'

/** 示例的版本号：新增示例时递增，已有安装会补上缺的那几个 */
const EXAMPLES_VERSION = 2
const EXAMPLES_VERSION_KEY = 'skills.examples-version'

/** 单个技能正文的长度上限，避免把整篇长文塞进提示 */
const MAX_INSTRUCTIONS_LENGTH = 8000

/** 全局技能目录，位于应用数据目录下 */
export function globalSkillDirectory(): string {
  return join(app.getPath('userData'), 'skills')
}

/** 项目技能目录，跟着项目走，方便随仓库一起提交 */
export function projectSkillDirectory(projectPath: string): string {
  return join(projectPath, '.mini-coding', 'skills')
}

interface SkillLocation {
  source: SkillSource
  directory: string
  /**
   * 外部工具的技能目录（Claude Code、Cursor 等）。
   * 这些目录归别的工具所有，这里只读：不给删除入口，也不往里写内置技能。
   */
  external?: boolean
  /** 展示用的来源名称，比如「Claude Code」 */
  label?: string
}

/**
 * 项目里其他工具的技能目录。
 * 认这些是为了让用户已有的技能包直接能用，不必再复制一份。
 */
const EXTERNAL_SKILL_DIRECTORIES: { path: string; label: string }[] = [
  { path: '.claude/skills', label: 'Claude Code' },
  { path: '.cursor/rules', label: 'Cursor' },
  { path: '.windsurf/rules', label: 'Windsurf' }
]

function locations(projectPath: string | null | undefined): SkillLocation[] {
  const list: SkillLocation[] = [{ source: 'global', directory: globalSkillDirectory() }]
  if (!projectPath) return list

  list.push({ source: 'project', directory: projectSkillDirectory(projectPath) })

  for (const external of EXTERNAL_SKILL_DIRECTORIES) {
    list.push({
      source: 'project',
      directory: join(projectPath, external.path),
      external: true,
      label: external.label
    })
  }

  return list
}

interface ParsedSkill {
  name: string
  description: string
  triggers: string[]
  instructions: string
}

/**
 * 解析 SKILL.md。
 * frontmatter 按 YAML 解析，兼容主流技能包里的多行块与数组写法；
 * 解析不了就退回逐行读 key: value，至少让老文件继续可用。
 */
function parseSkillFile(raw: string): ParsedSkill {
  const normalized = raw.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) {
    throw new Error('缺少 frontmatter：文件需要以 --- 开头')
  }

  const end = normalized.indexOf('\n---', 3)
  if (end < 0) throw new Error('frontmatter 缺少结束的 ---')

  const attributes = readFrontmatter(normalized.slice(4, end))
  const instructions = normalized.slice(end + 4).trim()

  return {
    name: readString(attributes.name),
    description: readString(attributes.description),
    triggers: readTriggers(attributes),
    instructions
  }
}

/** frontmatter 转成键值；YAML 不成立时退回平铺解析 */
function readFrontmatter(block: string): Record<string, unknown> {
  try {
    const parsed = parseYaml(block)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // 落到下面的逐行解析
  }

  const attributes: Record<string, unknown> = {}
  for (const line of block.split('\n')) {
    const separator = line.indexOf(':')
    if (separator < 0) continue

    const key = line.slice(0, separator).trim()
    if (key) attributes[key] = line.slice(separator + 1).trim()
  }
  return attributes
}

function readString(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

/**
 * 关键词来源。
 * 主流技能包用 `triggers` 或 `when_to_use` 描述触发时机，
 * 另外把 `description` 也当作检索词，避免只有说明的包在面板里搜不到。
 */
function readTriggers(attributes: Record<string, unknown>): string[] {
  const collected: string[] = []

  for (const key of ['triggers', 'when_to_use', 'whenToUse']) {
    const value = attributes[key]
    if (Array.isArray(value)) {
      collected.push(...value.map((item) => readString(item)).filter(Boolean))
    } else {
      const text = readString(value)
      if (text) collected.push(...text.split(/[,，]/))
    }
  }

  return [...new Set(collected.map((item) => item.trim()).filter(Boolean))]
}

function disabledIds(): Set<string> {
  const stored = readPreference<string[]>(DISABLED_KEY)
  return new Set(Array.isArray(stored) ? stored : [])
}

/** 技能说明文件的候选名字，按顺序找第一个存在的 */
const SKILL_FILE_CANDIDATES = [SKILL_FILE, 'README.md']

async function readSkillFile(directory: string): Promise<string> {
  for (const name of SKILL_FILE_CANDIDATES) {
    try {
      return await readFile(join(directory, name), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  throw new Error(`缺少 ${SKILL_FILE}`)
}

/** 内置技能的目录名，用来在列表里标出「内置」 */
const BUILTIN_SKILL_DIRECTORIES = new Set(EXAMPLE_SKILLS.map((skill) => skill.directory))

/** 扫描一个目录下的所有技能；目录不存在时按「没有技能」处理 */
async function scanLocation(location: SkillLocation, disabled: Set<string>): Promise<SkillView[]> {
  const entries = await readdir(location.directory).catch(() => [] as string[])
  const skills: SkillView[] = []

  for (const entry of entries) {
    const directory = join(location.directory, entry)
    const info = await stat(directory).catch(() => null)
    if (!info?.isDirectory()) continue

    // 外部目录可能和项目技能同名，用来源前缀区分，避免 id 撞车
    const prefix = location.external ? (location.label ?? 'external') : location.source
    const id = `${prefix}:${entry}`
    const builtin = location.source === 'global' && BUILTIN_SKILL_DIRECTORIES.has(entry)

    try {
      const parsed = parseSkillFile(await readSkillFile(directory))
      skills.push({
        id,
        name: parsed.name || entry,
        description: parsed.description,
        triggers: parsed.triggers,
        source: location.source,
        directory,
        builtin,
        enabled: !disabled.has(id),
        error: null,
        origin: location.label ?? null,
        external: location.external === true
      })
    } catch (error) {
      // 坏掉的技能只标记出来，不影响其余技能与启动
      skills.push({
        id,
        name: entry,
        description: '',
        triggers: [],
        source: location.source,
        directory,
        builtin,
        enabled: false,
        error: error instanceof Error ? error.message : String(error),
        origin: location.label ?? null,
        external: location.external === true
      })
    }
  }

  return skills
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/** 只写缺失的内置技能；已存在的（用户可能改过）不动，返回补回的数量 */
export async function restoreBuiltinSkills(): Promise<number> {
  const root = globalSkillDirectory()
  await mkdir(root, { recursive: true })

  let restored = 0

  for (const skill of EXAMPLE_SKILLS) {
    const file = join(root, skill.directory, SKILL_FILE)
    if (await fileExists(file)) continue

    await mkdir(join(root, skill.directory), { recursive: true })
    await writeFile(file, skill.content, 'utf8')
    restored += 1
  }

  return restored
}

/** 首次运行时写全部内置技能；升级时只补缺失的 */
async function ensureExampleSkills(): Promise<void> {
  const seeded = readPreference<boolean>(SEEDED_KEY) === true
  const version = readPreference<number>(EXAMPLES_VERSION_KEY) ?? 0
  if (seeded && version >= EXAMPLES_VERSION) return

  await restoreBuiltinSkills()
  writePreference(SEEDED_KEY, true)
  writePreference(EXAMPLES_VERSION_KEY, EXAMPLES_VERSION)
}

export async function listSkills(input: SkillListInput = {}): Promise<SkillView[]> {
  await ensureExampleSkills()

  const disabled = disabledIds()
  const groups = await Promise.all(
    locations(input.projectPath).map((location) => scanLocation(location, disabled))
  )

  // 内置的排在前面，其余按名称排，避免每次都跟着目录顺序变
  return groups.flat().sort((left, right) => {
    if (left.builtin !== right.builtin) return left.builtin ? -1 : 1
    return left.name.localeCompare(right.name, 'zh-Hans-CN')
  })
}

async function findSkill(input: SkillIdInput): Promise<SkillView | null> {
  const skills = await listSkills({ projectPath: input.projectPath })
  return skills.find((skill) => skill.id === input.id) ?? null
}

export function setSkillEnabled(input: SetSkillEnabledInput): void {
  const disabled = disabledIds()

  if (input.enabled) disabled.delete(input.id)
  else disabled.add(input.id)

  writePreference(DISABLED_KEY, [...disabled])
}

export async function removeSkill(input: SkillIdInput): Promise<void> {
  const skill = await findSkill(input)
  if (!skill) throw new Error('技能不存在')
  if (skill.external) throw new Error('这是其他工具的技能，只能在本应用里停用')

  await rm(skill.directory, { recursive: true, force: true })

  // 目录没了，停用记录也一并清掉
  const disabled = disabledIds()
  disabled.delete(input.id)
  writePreference(DISABLED_KEY, [...disabled])
}

/** 在系统文件管理器里打开技能目录 */
export async function revealSkill(input: SkillIdInput): Promise<void> {
  const skill = await findSkill(input)
  if (!skill) throw new Error('技能不存在')

  await shell.openPath(skill.directory)
}

/** 把选中的目录复制进全局技能目录 */
export async function importSkill(sourcePath: string, name?: string): Promise<SkillView> {
  await readSkillFile(sourcePath).catch((error: unknown) => {
    throw new Error(`所选目录不是技能：${error instanceof Error ? error.message : String(error)}`)
  })

  const directoryName = name ?? basename(sourcePath)
  const root = globalSkillDirectory()
  await mkdir(root, { recursive: true })

  const target = join(root, directoryName)
  await rm(target, { recursive: true, force: true })
  await cp(sourcePath, target, { recursive: true })

  const skills = await listSkills({})
  const imported = skills.find((skill) => skill.id === `global:${directoryName}`)
  if (!imported) throw new Error('导入后未能读取到技能，请检查目录内容')

  return imported
}

/** 压缩包里的技能：解到临时目录，找到带 SKILL.md 的那一层再按目录导入 */
export async function importSkillZip(sourcePath: string): Promise<SkillView> {
  const temporary = await mkdtemp(join(tmpdir(), 'mini-coding-skill-'))

  try {
    await extractZip(await readFile(sourcePath), temporary)

    const root = await locateSkillRoot(temporary)
    const name = basename(sourcePath).replace(/\.zip$/i, '')

    return await importSkill(root, name)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

/** 压缩包的根目录本身是技能，或只有一个顶层目录是技能 */
async function locateSkillRoot(directory: string): Promise<string> {
  if (await fileExists(join(directory, SKILL_FILE))) return directory

  const entries = await readdir(directory, { withFileTypes: true })
  const directories = entries.filter((entry) => entry.isDirectory())

  if (directories.length === 1) {
    const child = join(directory, directories[0].name)
    if (await fileExists(join(child, SKILL_FILE))) return child
  }

  throw new Error('压缩包里没有找到 SKILL.md')
}

/**
 * 读取本轮启用技能的正文，供拼进系统提示。
 * 已停用、解析失败或已删除的技能会被跳过，不让生成直接失败。
 */
export async function readSkillInstructions(
  ids: string[],
  projectPath: string | null
): Promise<SystemPromptSkill[]> {
  if (ids.length === 0) return []

  const available = await listSkills({ projectPath })
  const picked: SystemPromptSkill[] = []

  for (const id of ids) {
    const skill = available.find((item) => item.id === id)
    if (!skill || !skill.enabled || skill.error) continue

    try {
      const instructions = parseSkillFile(await readSkillFile(skill.directory)).instructions
      if (!instructions) continue

      picked.push({
        name: skill.name,
        instructions:
          instructions.length > MAX_INSTRUCTIONS_LENGTH
            ? `${instructions.slice(0, MAX_INSTRUCTIONS_LENGTH)}\n（技能正文过长，已截断）`
            : instructions
      })
    } catch {
      // 读取过程中文件被删掉等情况直接跳过
    }
  }

  return picked
}

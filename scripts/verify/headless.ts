/**
 * 主进程侧的回归套件：不依赖模型服务，覆盖纯逻辑、数据库与文件行为。
 * 由 scripts/verify/run.mjs 打包后用 Electron 运行（需要 app / protocol / net）。
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, net } from 'electron'
import {
  buildSystemPrompt,
  estimateTokens,
  mergeMemoryEntries,
  parseMemoryCandidates,
  splitForCompaction
} from '@mini-coding/agent-core'
import { buildPreviewUrl, parsePreviewUrl } from '@mini-coding/shared'
import { appendMessage, listMessages } from '../../apps/desktop/src/main/storage/messageRepository'
import { closeDatabase, getDatabase } from '../../apps/desktop/src/main/storage/database'
import { createProject } from '../../apps/desktop/src/main/storage/projectRepository'
import { createSession } from '../../apps/desktop/src/main/storage/sessionRepository'
import { restoreSession, rewindSession } from '../../apps/desktop/src/main/services/rewindService'
import { readMemory, saveMemory } from '../../apps/desktop/src/main/services/memoryService'
import { buildFilePreview } from '../../apps/desktop/src/main/services/filePreviewService'
import {
  registerPreviewProtocol,
  registerPreviewScheme
} from '../../apps/desktop/src/main/services/previewProtocol'
import { listSkills, importSkillZip, readSkillInstructions, restoreBuiltinSkills } from '../../apps/desktop/src/main/services/skillService'
import { getPluginToolDefinitions, listPluginStates, refreshPlugins } from '../../apps/desktop/src/main/services/pluginRuntime'
import { listPlugins, restoreBuiltinPlugins } from '../../apps/desktop/src/main/services/pluginService'

// 协议声明必须发生在 app ready 之前
registerPreviewScheme()

const workspace = join(tmpdir(), 'mini-coding-verify')
const projectPath = join(workspace, 'project')
const userData = join(workspace, 'userData')

rmSync(workspace, { recursive: true, force: true })
for (const dir of [projectPath, userData]) mkdirSync(dir, { recursive: true })
app.setPath('userData', userData)

const failures: string[] = []

function check(label: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    console.log(`  ✓ ${label}`)
    return
  }

  failures.push(label)
  console.log(`  ✗ ${label}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

function group(title: string): void {
  console.log(`\n${title}`)
}

/** 手搓一个 stored 方式的 zip，用来验证解包逻辑，不依赖外部打包工具 */
function buildStoredZip(files: { name: string; content: string }[]): Buffer {
  const parts: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.from(file.content, 'utf8')

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x800, 8)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)

    parts.push(local, name, data)
    centrals.push(central, name)
    offset += local.length + name.length + data.length
  }

  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)

  return Buffer.concat([...parts, directory, end])
}

function write(relative: string, content: string): void {
  const target = join(projectPath, relative)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(target, content, 'utf8')
}

async function main(): Promise<void> {
  await app.whenReady()
  registerPreviewProtocol()
  getDatabase()

  group('估算与切分')
  check('中文按字计', estimateTokens('一二三') === 3, estimateTokens('一二三'))
  check('英文按四字符计', estimateTokens('abcdefgh') === 2, estimateTokens('abcdefgh'))
  check('没有内容时为 0', estimateTokens('') === 0)

  const demo = [
    { role: 'user' },
    { role: 'assistant' },
    { role: 'user' },
    { role: 'assistant' },
    { role: 'user' },
    { role: 'assistant' }
  ] as { role: string }[]
  const split = splitForCompaction(demo, 1)
  check('保留最近一轮', split.recent.length === 2, split.recent.length)
  check('其余进摘要', split.older.length === 4, split.older.length)
  check('轮数足够时不压缩', splitForCompaction(demo, 10).older.length === 0)

  group('系统提示分区')
  const prompt = buildSystemPrompt({
    projectName: '验证项目',
    projectPath: '/tmp/verify',
    summary: '早前的摘要正文',
    memory: ['提交信息用中文'],
    skills: [{ name: '测试', instructions: '先跑基线' }]
  })
  check('带摘要分区', prompt.includes('# 更早对话的摘要') && prompt.includes('早前的摘要正文'))
  check('带记忆分区', prompt.includes('# 项目记忆') && prompt.includes('- 提交信息用中文'))
  check('带技能分区', prompt.includes('# 本轮技能') && prompt.includes('先跑基线'))
  check('分区顺序：摘要先于技能', prompt.indexOf('摘要') < prompt.indexOf('本轮技能'))

  group('对话回退')
  const project = createProject({ name: '验证项目', path: projectPath })
  const session = createSession({ projectId: project.id, title: '回退验证' })

  for (let index = 1; index <= 3; index += 1) {
    appendMessage({ sessionId: session.id, role: 'user', content: `问题 ${index}` })
    appendMessage({ sessionId: session.id, role: 'assistant', content: `回答 ${index}` })
  }

  const history = listMessages(session.id)
  check('初始全部可见', history.every((message) => !message.hidden) && history.length === 6)

  const secondUser = history.filter((message) => message.role === 'user')[1]
  const rewound = rewindSession(session.id, secondUser.id)
  check('回退点之后隐藏', rewound.filter((message) => message.hidden).length === 3, rewound.filter((m) => m.hidden).length)
  check('消息仍在库里', rewound.length === 6)

  restoreSession(session.id)
  check('取消回退后全部可见', listMessages(session.id).every((message) => !message.hidden))

  rewindSession(session.id, secondUser.id)
  appendMessage({ sessionId: session.id, role: 'user', content: '换一条路' })
  const afterNew = listMessages(session.id)
  check('回退后新消息清掉隐藏部分', afterNew.length === 4, afterNew.length)
  check('没有残留隐藏标记', afterNew.every((message) => !message.hidden))

  group('项目记忆')
  const empty = await readMemory(projectPath)
  check('初始为空模板', empty.entries.length === 0)

  await saveMemory(projectPath, '# 项目记忆\n\n- 用 pnpm\n- 提交信息用中文\n')
  const saved = await readMemory(projectPath)
  check('解析出条目', saved.entries.length === 2, saved.entries)

  const merged = mergeMemoryEntries(saved.entries, ['用 pnpm', '日志用中文', '日志用中文'])
  check('去重后只加新条目', merged.added.length === 1 && merged.added[0] === '日志用中文', merged.added)
  check('重复候选不重复写入', mergeMemoryEntries(saved.entries, ['用 pnpm']).added.length === 0)
  check('解析模型输出', parseMemoryCandidates('["a", "b"]').length === 2)
  check('非数组输出被忽略', parseMemoryCandidates('这里没有数组').length === 0)

  group('预览协议')
  write('report.html', '<!doctype html><html><body>hi</body></html>')
  write('style.css', 'body { color: #333; }')

  const html = await buildFilePreview({ path: 'report.html', root: projectPath })
  check('页面归为 html', html.kind === 'html' && html.url?.startsWith('mc-preview://') === true)

  const pageResponse = await net.fetch(html.url as string)
  check('页面可以加载', pageResponse.status === 200)
  check('单独下发策略', (pageResponse.headers.get('content-security-policy') ?? '').includes('script-src mc-preview:'))

  const styleResponse = await net.fetch(html.url!.replace('report.html', 'style.css'))
  check('同目录资源可以加载', styleResponse.status === 200)

  const traversal = await net.fetch(html.url!.replace('report.html', '..%2Fsecret.txt'))
  check('越界请求被拒绝', traversal.status === 403, traversal.status)

  const foreign = await net.fetch(buildPreviewUrl(join(workspace, 'elsewhere.html')))
  check('未授权目录被拒绝', foreign.status === 403, foreign.status)

  check('地址可解析回来', parsePreviewUrl(html.url as string)?.relative === 'report.html')

  group('示例技能')
  const skills = await listSkills()
  const names = skills.map((skill) => skill.name)
  check('示例技能已落盘', skills.length >= 4, names)
  check('包含审查技能', names.includes('代码审查'), names)
  check('包含测试技能', names.includes('测试'), names)
  check('包含自动修复技能', names.includes('自动修复'), names)
  check('包含重构技能', names.includes('安全重构'), names)

  const reviewSkill = skills.find((skill) => skill.name === '代码审查')
  const instructions = reviewSkill ? await readSkillInstructions([reviewSkill.id], null) : []
  check('技能正文可读取', instructions[0]?.instructions.includes('先确定看什么') === true)

  const workflowSkills = ['代码审查', '测试', '自动修复', '安全重构']
  check(
    '四个工作流技能都标记为内置',
    workflowSkills.every((name) => skills.find((skill) => skill.name === name)?.builtin === true),
    skills.map((skill) => `${skill.name}:${skill.builtin}`)
  )
  check('内置的排在列表前面', skills[0]?.builtin === true, skills[0]?.name)
  check(
    '内置技能覆盖了审查 / 测试 / 修复 / 重构',
    workflowSkills.every((name) => skills.some((skill) => skill.name === name))
  )

  group('内置内容可恢复')
  rmSync(join(userData, 'skills', 'testing'), { recursive: true, force: true })
  check('删掉一个内置技能后列表里没有', !(await listSkills()).some((skill) => skill.id === 'global:testing'))

  check('恢复只补缺失的', (await restoreBuiltinSkills()) === 1)
  check(
    '补回后仍是内置并可用',
    (await listSkills()).some((skill) => skill.id === 'global:testing' && skill.builtin)
  )
  check('都在时再恢复不会重复写', (await restoreBuiltinSkills()) === 0)

  group('技能压缩包导入')
  const zipPath = join(workspace, 'demo-skill.zip')
  writeFileSync(
    zipPath,
    buildStoredZip([
      {
        name: 'demo-skill/SKILL.md',
        content: '---\nname: 压缩包技能\ndescription: 从压缩包导入\ntriggers: zip\n---\n\n按压缩包里的说明做事。\n'
      }
    ])
  )

  const imported = await importSkillZip(zipPath)
  check('压缩包导入成功', imported.name === '压缩包技能', imported.name)
  check('落在全局技能目录', imported.id === 'global:demo-skill', imported.id)

  const afterImport = await listSkills()
  check('列表里能看到导入的技能', afterImport.some((skill) => skill.id === 'global:demo-skill'))

  const evilPath = join(workspace, 'evil.zip')
  writeFileSync(
    evilPath,
    buildStoredZip([{ name: '../escaped.md', content: '越界' }])
  )

  let blocked = false
  try {
    await importSkillZip(evilPath)
  } catch (error) {
    blocked = String(error).includes('越界')
  }
  check('压缩包越界路径被拒绝', blocked)

  group('插件平台')
  write('package.json', JSON.stringify({ name: 'verify', scripts: { hello: 'node -e "console.log(42)"' } }, null, 2))
  write('src/a.ts', 'export const a = 1\n')
  write('src/a.test.ts', 'test\n')

  const plugins = await listPlugins()
  check('示例插件已落盘', plugins.length >= 3, plugins.map((plugin) => plugin.id))

  const ids = plugins.map((plugin) => plugin.id)
  check('包含运行脚本插件', ids.includes('run-script'), ids)
  check('包含相关测试插件', ids.includes('affected-tests'), ids)
  check(
    '三个插件都标记为内置且在列表前面',
    plugins.every((plugin) => plugin.builtin) && plugins.length >= 3,
    plugins.map((plugin) => `${plugin.id}:${plugin.builtin}`)
  )

  rmSync(join(userData, 'plugins', 'run-script.js'), { force: true })
  check('删除后插件从列表消失', !(await listPlugins()).some((plugin) => plugin.id === 'run-script'))
  check('恢复只补缺失的插件', (await restoreBuiltinPlugins()) === 1)
  check(
    '补回后仍是内置',
    (await listPlugins()).some((plugin) => plugin.id === 'run-script' && plugin.builtin)
  )
  check('都在时再恢复不会重复写', (await restoreBuiltinPlugins()) === 0)

  await refreshPlugins(plugins.map((plugin) => ({ id: plugin.id, path: plugin.path, enabled: true })))
  const definitions = getPluginToolDefinitions()
  const toolNames = definitions.map((definition) => definition.name)
  check('插件工具进入工具表', toolNames.includes('run_script') && toolNames.includes('affected_tests'), toolNames)

  const executeTool = definitions.find((definition) => definition.name === 'run_script')
  const readTool = definitions.find((definition) => definition.name === 'affected_tests')
  check('执行类工具标记为 execute', executeTool?.risk === 'execute', executeTool?.risk)
  check('只读工具标记为 read', readTool?.risk === 'read', readTool?.risk)

  const context = {
    workspaceRoot: projectPath,
    signal: new AbortController().signal,
    requestPermission: async () => true
  }

  const scriptOutput = await executeTool!.execute({ name: 'hello' }, context)
  check('插件能执行项目脚本', String(scriptOutput).includes('42'), String(scriptOutput).slice(0, 200))

  const missingScript = await executeTool!.execute({ name: 'not-exists' }, context)
  check('未声明的脚本被拒绝', String(missingScript).includes('没有这个脚本'), String(missingScript).slice(0, 120))

  const affected = await readTool!.execute({ paths: 'src/a.ts' }, context)
  check('能推断出对应测试', String(affected).includes('src/a.test.ts'), String(affected))

  const notFound = await readTool!.execute({ paths: 'src/b.ts' }, context)
  check('没有测试时如实说明', String(notFound).includes('没有找到'), String(notFound))

  const listing = listPluginStates().find((state) => state.id === 'affected-tests')
  check('插件加载无错误', listing?.error === null, listing?.error)

  closeDatabase()
  console.log(
    failures.length === 0
      ? '\n主进程套件全部通过'
      : `\n主进程套件失败 ${failures.length} 项：${failures.join('、')}`
  )
  app.exit(failures.length === 0 ? 0 : 1)
}

main().catch((error: unknown) => {
  console.error('套件执行出错：', error)
  app.exit(1)
})

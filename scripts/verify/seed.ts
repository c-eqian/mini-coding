/**
 * 界面套件的种子数据：一个 git 项目、一个模型连接、一个带代码块的会话。
 * 由 scripts/verify/run.mjs 在启动应用之前调用。
 */
import { execFile } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { app } from 'electron'
import { closeDatabase } from '../../apps/desktop/src/main/storage/database'
import { saveModelConfig } from '../../apps/desktop/src/main/storage/modelConfigRepository'
import { appendMessage } from '../../apps/desktop/src/main/storage/messageRepository'
import { createProject } from '../../apps/desktop/src/main/storage/projectRepository'
import { createSession } from '../../apps/desktop/src/main/storage/sessionRepository'

const run = promisify(execFile)

const userData = process.env.VERIFY_USER_DATA
const projectPath = process.env.VERIFY_PROJECT

if (!userData || !projectPath) {
  console.error('缺少 VERIFY_USER_DATA / VERIFY_PROJECT')
  app.exit(1)
} else {
  app.setPath('userData', userData)

  process.env.GIT_CONFIG_GLOBAL = join(userData, 'gitconfig')
  process.env.GIT_CONFIG_NOSYSTEM = '1'
  process.env.GIT_AUTHOR_NAME = 'verify'
  process.env.GIT_AUTHOR_EMAIL = 'verify@example.com'
  process.env.GIT_COMMITTER_NAME = 'verify'
  process.env.GIT_COMMITTER_EMAIL = 'verify@example.com'

  void (async () => {
    await app.whenReady()

    rmSync(projectPath, { recursive: true, force: true })
    mkdirSync(projectPath, { recursive: true })
    writeFileSync(join(projectPath, 'a.txt'), '第一行\n', 'utf8')

    try {
      await run('git', ['init'], { cwd: projectPath })
      await run('git', ['add', '-A'], { cwd: projectPath })
      await run('git', ['commit', '-m', '初始提交'], { cwd: projectPath })
      // 留一处未提交的改动，改动入口才有数字
      writeFileSync(join(projectPath, 'a.txt'), '第一行\n改过的第二行\n', 'utf8')
    } catch {
      // 没有 git 时跳过，不影响其余断言
    }

    const model = saveModelConfig({
      providerId: 'openai',
      label: '验证模型',
      models: ['verify-model'],
      model: 'verify-model',
      baseUrl: 'http://127.0.0.1:1/v1',
      apiKey: 'sk-verify'
    })

    const project = createProject({ name: '验证项目', path: projectPath })
    const session = createSession({
      projectId: project.id,
      title: '复制验证',
      modelConfigId: model.id,
      model: 'verify-model'
    })

    appendMessage({ sessionId: session.id, role: 'user', content: '给我一段示例代码' })
    appendMessage({
      sessionId: session.id,
      role: 'assistant',
      content: '```ts\nconst answer = 42\n```\n\n以上就是示例。'
    })

    // 再补一个带 PDF 产物的轮次，用来验证预览面板里的 PDF 查看器
    const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 320 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 58 >> stream
BT /F1 26 Tf 40 110 Td (PDF OK) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
trailer << /Root 1 0 R >>
%%EOF
`
    writeFileSync(join(projectPath, 'doc.pdf'), pdf, 'utf8')

    appendMessage({
      sessionId: session.id,
      role: 'assistant',
      content: '我把说明写成了 doc.pdf。',
      toolCalls: [{ id: 'call-pdf', name: 'write_file', arguments: '{"path":"doc.pdf"}' }]
    })
    appendMessage({
      sessionId: session.id,
      role: 'tool',
      content: '已写入 doc.pdf',
      toolCallId: 'call-pdf',
      toolStatus: 'success'
    })

    closeDatabase()
    console.log('界面套件种子就绪')
    app.exit(0)
  })().catch((error: unknown) => {
    console.error('种子失败：', error)
    app.exit(1)
  })
}

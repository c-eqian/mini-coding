import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUp, Paperclip, Sparkles, Square, X } from 'lucide-react'
import type { WorkspaceFile } from '@mini-coding/shared'
import { isImagePath } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { useLayoutStore } from '@renderer/stores/layout'
import { usePluginStore } from '@renderer/stores/plugin'
import { useProjectStore } from '@renderer/stores/project'
import { useSkillStore } from '@renderer/stores/skill'
import {
  filterEntries,
  pluginCommandEntries,
  runPluginCommand,
  runSlashCommand,
  type SlashEntry
} from './commands'
import { FileMenu } from './FileMenu'
import { PermissionModeSwitcher, cyclePermissionMode } from './PermissionModeSwitcher'
import { SlashMenu } from './SlashMenu'

interface ComposerProps {
  /** 生成中或没有可用模型时不可发送 */
  disabled: boolean
  streaming: boolean
  placeholder: string
  onSend: (prompt: string, skillIds: string[]) => void
  onStop: () => void
}

const NOTICE_DURATION_MS = 3200
/** 文件搜索的防抖：连打时只在停顿后查一次索引 */
const FILE_SEARCH_DEBOUNCE_MS = 80

/** 输入区：Enter 发送，Shift + Enter 换行；以 / 开头时打开命令与技能面板 */
export function Composer({ disabled, streaming, placeholder, onSend, onStop }: ComposerProps) {
  const sessionId = useChatStore((state) => state.sessionId)
  const permissionMode = useChatStore((state) => state.permissionMode)
  const setPermissionMode = useChatStore((state) => state.setPermissionMode)

  const [value, setValue] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  /** 正在浏览的历史输入下标；null 表示没在浏览。只影响交互，不必触发渲染 */
  const historyRef = useRef<number | null>(null)

  const areaRef = useRef<HTMLTextAreaElement>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 按会话保存的草稿：切走再回来内容还在 */
  const drafts = useRef(new Map<string, string>())
  /** 开始翻历史之前输入框里的内容，翻回底部时还原它 */
  const draftBeforeHistory = useRef('')
  const previousSession = useRef<string | null>(null)
  const valueRef = useRef(value)
  valueRef.current = value

  const skills = useSkillStore((state) => state.skills)
  const selected = useSkillStore((state) => state.selected)
  const toggleSelected = useSkillStore((state) => state.toggleSelected)
  const plugins = usePluginStore((state) => state.plugins)

  // 损坏或已停用的技能不能选
  const usableSkills = useMemo(
    () => skills.filter((skill) => skill.enabled && !skill.error),
    [skills]
  )
  const selectedSkills = useMemo(
    () => usableSkills.filter((skill) => selected.includes(skill.id)),
    [usableSkills, selected]
  )

  const pluginCommands = useMemo(() => pluginCommandEntries(plugins), [plugins])

  const projectPath = useProjectStore(
    (state) => state.projects.find((item) => item.id === state.activeProjectId)?.path ?? null
  )

  // 末尾以 / 开头的词就展开面板：允许先写内容再用斜杠挑命令/技能
  const slashToken = useMemo(() => {
    const match = /(^|\s)\/([^\s/]*)$/.exec(value)
    if (!match) return null
    return { query: match[2], start: match.index + match[1].length }
  }, [value])

  const slashOpen = slashToken !== null && !dismissed
  const entries = useMemo(
    () => (slashOpen ? filterEntries(slashToken?.query ?? '', usableSkills, pluginCommands) : []),
    [slashOpen, slashToken, usableSkills, pluginCommands]
  )

  /** 输入框末尾的 @ 引用；query 是 @ 之后到末尾的内容 */
  const fileToken = useMemo(() => {
    const match = /(^|\s)@([^\s@]*)$/.exec(value)
    if (!match) return null
    return { query: match[2], start: match.index + match[1].length }
  }, [value])
  const fileQuery = fileToken?.query ?? ''
  const fileOpen = !slashOpen && fileToken !== null && !dismissed

  const [files, setFiles] = useState<WorkspaceFile[]>([])
  const [filesLoading, setFilesLoading] = useState(false)

  useEffect(() => {
    if (!fileOpen || !projectPath) {
      setFiles([])
      setFilesLoading(false)
      return
    }

    let cancelled = false
    setFilesLoading(true)

    const timer = setTimeout(() => {
      void window.api.workspace
        .searchFiles({ projectPath, query: fileQuery, limit: 20 })
        .then((list) => {
          if (!cancelled) setFiles(list)
        })
        .catch(() => {
          // 索引读不到时当作没有匹配，不打断输入
          if (!cancelled) setFiles([])
        })
        .finally(() => {
          if (!cancelled) setFilesLoading(false)
        })
    }, FILE_SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [fileOpen, projectPath, fileQuery])

  useEffect(() => {
    setActiveIndex(0)
  }, [value])

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    },
    []
  )

  /** ↑ / ↓ 召回历史输入；返回是否接管了这次按键 */
  const recallHistory = useCallback(
    (direction: -1 | 1): boolean => {
      const history = useChatStore
        .getState()
        .messages.filter((message) => message.role === 'user')
        .map((message) => message.content)

      if (history.length === 0) return false

      if (direction === -1) {
        const current = historyRef.current
        // 第一次往上翻时，把输入框里现有的内容记下来（以 DOM 为准，见眼前即所得）
        if (current === null) draftBeforeHistory.current = areaRef.current?.value ?? valueRef.current

        const next = current === null ? history.length - 1 : Math.max(0, current - 1)
        historyRef.current = next
        setValue(history[next])
        return true
      }

      const current = historyRef.current
      if (current === null) return false

      const next = current + 1
      if (next >= history.length) {
        // 翻过最早一条之后回到开始翻之前的内容
        historyRef.current = null
        setValue(draftBeforeHistory.current)
        return true
      }

      historyRef.current = next
      setValue(history[next])
      return true
    },
    []
  )

  // 切换会话时把当前内容存进旧会话的草稿，再把新会话的草稿取出来
  useEffect(() => {
    const previous = previousSession.current
    if (previous === sessionId) return

    if (previous) drafts.current.set(previous, valueRef.current)
    setValue(sessionId ? (drafts.current.get(sessionId) ?? '') : '')
    historyRef.current = null
    previousSession.current = sessionId
  }, [sessionId])

  useEffect(() => {
    function focusComposer(): void {
      areaRef.current?.focus()
    }

    /**
     * 输入框没聚焦时也能用 ↑ / ↓ 翻历史：
     * 只要焦点不在可编辑区域、没有弹层、也没有在选文字，就抢过来并聚焦输入框。
     */
    function handleWindowKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (useLayoutStore.getState().settingsVisible) return

      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }

      // 正在选文字时方向键是调整选区，不要抢
      if (window.getSelection()?.toString()) return

      const area = areaRef.current
      if (!area) return

      event.preventDefault()
      area.focus()
      recallHistory(event.key === 'ArrowUp' ? -1 : 1)
    }

    window.addEventListener('focus-composer', focusComposer)
    window.addEventListener('keydown', handleWindowKeyDown)
    return () => {
      window.removeEventListener('focus-composer', focusComposer)
      window.removeEventListener('keydown', handleWindowKeyDown)
    }
  }, [recallHistory])

  const canSend = !disabled && !streaming && value.trim().length > 0

  function showNotice(message: string): void {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_DURATION_MS)
  }

  async function submitSlash(text: string): Promise<void> {
    const result = await runSlashCommand(text)
    if (result.ok) setValue('')
    if (result.message) showNotice(result.message)
  }

  /** 图片走附件通道（内容会随消息发给模型），其它文件只插入路径交给 read_file */
  async function insertAttachment(): Promise<void> {
    const picked = await window.api.file.pick()
    if (!picked) return

    if (sessionId && isImagePath(picked.path)) {
      const saved = await window.api.attachment
        .save({ sessionId, path: picked.path })
        .catch(() => null)

      if (saved) {
        const current = valueRef.current.trimEnd()
        setValue(current ? `${current} ${saved.markdown}` : saved.markdown)
        setDismissed(true)
        areaRef.current?.focus()
        return
      }
    }

    const current = valueRef.current.trimEnd()
    setValue(current ? `${current} ${picked.path}` : picked.path)
    setDismissed(true)
    areaRef.current?.focus()
  }

  function submit(): void {
    const text = value.trim()
    if (!text) return

    if (text.startsWith('/')) {
      setDismissed(true)
      void submitSlash(text)
      return
    }

    if (!canSend) return
    setValue('')
    historyRef.current = null
    if (sessionId) drafts.current.set(sessionId, '')
    onSend(
      text,
      selectedSkills.map((skill) => skill.id)
    )
    // 发完继续留在输入框里，方便接着按 ↑ 翻历史或直接输入下一条
    areaRef.current?.focus()
  }

  /** 选中一行：技能加入本轮选择，命令立即执行 */
  function pickEntry(entry: SlashEntry): void {
    // 去掉末尾那个 /词，保留用户已经写下的内容
    const token = slashToken
    const before = token ? valueRef.current.slice(0, token.start) : ''
    const after = token ? valueRef.current.slice(token.start + 1 + token.query.length) : ''
    const rest = `${before}${after}`.replace(/\s+$/, '')

    if (entry.kind === 'skill') {
      toggleSelected(entry.skill.id)
      setValue(rest)
      setDismissed(true)
      return
    }

    if (entry.kind === 'plugin-command') {
      setValue(rest)
      setDismissed(true)
      void (async () => {
        const result = await runPluginCommand(entry.pluginCommand.name, '')
        if (result.message) showNotice(result.message)
      })()
      return
    }

    if (entry.command.usage) {
      // 命令只有写在整段开头才会被执行，所以已经写了内容时把命令挪到前面，原文当参数
      setValue(rest ? `/${entry.command.name} ${rest}` : `/${entry.command.name} `)
      setDismissed(false)
      return
    }

    setDismissed(true)
    void submitSlash(`/${entry.command.name}`)
  }

  /** 两个面板共用的按键处理；返回是否接管了这次按键 */
  function handleMenuKey(
    event: KeyboardEvent<HTMLTextAreaElement>,
    count: number,
    pick: (index: number) => void
  ): boolean {
    if (count === 0) return false

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % count)
      return true
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (index - 1 + count) % count)
      return true
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      pick(activeIndex)
      return true
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      pick(activeIndex)
      return true
    }

    return false
  }

  /** 选中文件：把 @ 后面的内容换成相对路径，末尾补一个空格方便接着写 */
  function pickFile(file: WorkspaceFile): void {
    if (!fileToken) return

    // 路径里有空格时必须用引号包起来，否则识别时会断在空格上
    const reference = /\s/.test(file.path) ? `@"${file.path}"` : `@${file.path}`
    setValue(`${valueRef.current.slice(0, fileToken.start)}${reference} `)
    setDismissed(true)
    areaRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.nativeEvent.isComposing) return

    // Esc 先处理：即使一条都没匹配，也要能关掉面板
    if ((fileOpen || slashOpen) && event.key === 'Escape') {
      event.preventDefault()
      setDismissed(true)
      return
    }

    // 两个面板不会同时打开；谁打开谁接管按键
    if (fileOpen && handleMenuKey(event, files.length, (index) => pickFile(files[index]))) return
    if (slashOpen && handleMenuKey(event, entries.length, (index) => pickEntry(entries[index]))) return

    // 历史召回：已经在浏览历史时随时接管；否则只在光标位于首行时接管 ↑，
    // 免得抢走多行编辑里正常的上下移动
    if (!slashOpen && !fileOpen && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const atStart = event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0
      const browsing = historyRef.current !== null
      const takeOver =
        event.key === 'ArrowUp' ? browsing || atStart : browsing

      if (takeOver) {
        event.preventDefault()
        recallHistory(event.key === 'ArrowUp' ? -1 : 1)
        return
      }
    }

    // Shift + Tab 循环切权限模式：生成中也能随时切，不必先停
    if (event.key === 'Tab' && event.shiftKey) {
      event.preventDefault()
      void setPermissionMode(cyclePermissionMode(permissionMode))
      return
    }

    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    submit()
  }

  return (
    <div className="shrink-0 px-4 pb-4">
      <div className="relative mx-auto max-w-3xl">
        {notice && (
          <p className="mb-2 truncate rounded-md border border-border bg-overlay px-2 py-1 text-[11px] text-fg-muted">
            {notice}
          </p>
        )}

        {fileOpen && (
          <FileMenu
            files={files}
            activeIndex={activeIndex}
            emptyHint={
              !projectPath ? '先在左侧添加并选择一个项目' : filesLoading ? '正在读取文件…' : '没有匹配的文件'
            }
            onPick={pickFile}
            onHover={setActiveIndex}
          />
        )}

        {slashOpen && (
          <SlashMenu
            entries={entries}
            activeIndex={activeIndex}
            selectedSkillIds={selected}
            onPick={pickEntry}
            onHover={setActiveIndex}
          />
        )}

        <div className="rounded-card border border-border bg-overlay p-3">
          {selectedSkills.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {selectedSkills.map((skill) => (
                <span
                  key={skill.id}
                  className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-fg-muted"
                >
                  <Sparkles size={11} />
                  {skill.name}
                  <button
                    type="button"
                    aria-label={`移除技能 ${skill.name}`}
                    onClick={() => toggleSelected(skill.id)}
                    className="transition-colors hover:text-fg"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={areaRef}
            rows={2}
            value={value}
            disabled={disabled}
            onChange={(event) => {
              setValue(event.target.value)
              historyRef.current = null
              // 每次输入都重新打开面板，Esc 关掉后继续输入还能再看到
              setDismissed(false)
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-fg-muted disabled:cursor-not-allowed"
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-label="命令面板"
                title="输入 / 查看可用命令与技能"
                onClick={() =>
                  setValue((current) => (current.trim() ? `${current.replace(/\s+$/, '')} /` : '/'))
                }
                className={cn(
                  'grid h-7 w-7 shrink-0 place-items-center rounded-md font-mono text-sm transition-colors',
                  slashOpen ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:text-fg'
                )}
              >
                /
              </button>

              <button
                type="button"
                aria-label="文件引用"
                title="输入 @ 引用工作区文件"
                onClick={() => {
                  setDismissed(false)
                  setValue((current) => `${current}@`)
                  areaRef.current?.focus()
                }}
                className={cn(
                  'grid h-7 w-7 shrink-0 place-items-center rounded-md font-mono text-sm transition-colors',
                  fileOpen ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:text-fg'
                )}
              >
                @
              </button>

              <PermissionModeSwitcher />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={disabled}
                aria-label="插入文件路径"
                title="插入文件路径"
                onClick={() => void insertAttachment()}
                className="grid h-7 w-7 place-items-center rounded-md text-fg-muted transition-colors hover:text-fg disabled:opacity-50"
              >
                <Paperclip size={14} />
              </button>

              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="停止生成"
                  title="停止生成"
                  className="grid h-7 w-7 place-items-center rounded-md border border-border text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                >
                  <Square size={12} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSend}
                  aria-label="发送"
                  title="发送"
                  className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-fg transition-opacity disabled:opacity-40"
                >
                  <ArrowUp size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

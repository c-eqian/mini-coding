import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUp, Paperclip, Sparkles, Square, X } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { usePluginStore } from '@renderer/stores/plugin'
import { useSkillStore } from '@renderer/stores/skill'
import {
  filterEntries,
  pluginCommandEntries,
  runPluginCommand,
  runSlashCommand,
  type SlashEntry
} from './commands'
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

/** 输入区：Enter 发送，Shift + Enter 换行；以 / 开头时打开命令与技能面板 */
export function Composer({ disabled, streaming, placeholder, onSend, onStop }: ComposerProps) {
  const sessionId = useChatStore((state) => state.sessionId)

  const [value, setValue] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  /** 正在浏览的历史输入下标；null 表示没在浏览 */
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)

  const areaRef = useRef<HTMLTextAreaElement>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 按会话保存的草稿：切走再回来内容还在 */
  const drafts = useRef(new Map<string, string>())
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

  // 只在输入命令名的阶段展开面板，敲了空格就交给正常输入
  const menuOpen = value.startsWith('/') && !/\s/.test(value) && !dismissed
  const entries = useMemo(
    () => (menuOpen ? filterEntries(value.slice(1), usableSkills, pluginCommands) : []),
    [menuOpen, value, usableSkills, pluginCommands]
  )

  useEffect(() => {
    setActiveIndex(0)
  }, [value])

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    },
    []
  )

  // 切换会话时把当前内容存进旧会话的草稿，再把新会话的草稿取出来
  useEffect(() => {
    const previous = previousSession.current
    if (previous === sessionId) return

    if (previous) drafts.current.set(previous, valueRef.current)
    setValue(sessionId ? (drafts.current.get(sessionId) ?? '') : '')
    setHistoryIndex(null)
    previousSession.current = sessionId
  }, [sessionId])

  useEffect(() => {
    function focusComposer(): void {
      areaRef.current?.focus()
    }

    window.addEventListener('focus-composer', focusComposer)
    return () => window.removeEventListener('focus-composer', focusComposer)
  }, [])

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

  /** 把选中的文件路径插进输入框，内容交给 read_file 工具按需读取 */
  async function insertAttachment(): Promise<void> {
    const picked = await window.api.file.pick()
    if (!picked) return

    const current = valueRef.current.trimEnd()
    setValue(current ? `${current} ${picked.path}` : picked.path)
    setDismissed(true)
    areaRef.current?.focus()
  }

  /** ↑ / ↓ 召回历史输入；返回是否接管了这次按键 */
  function recallHistory(direction: -1 | 1): boolean {
    const history = useChatStore
      .getState()
      .messages.filter((message) => message.role === 'user')
      .map((message) => message.content)

    if (history.length === 0) return false

    if (direction === -1) {
      const next = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1)
      setHistoryIndex(next)
      setValue(history[next])
      return true
    }

    if (historyIndex === null) return false

    const next = historyIndex + 1
    if (next >= history.length) {
      setHistoryIndex(null)
      setValue(sessionId ? (drafts.current.get(sessionId) ?? '') : '')
      return true
    }

    setHistoryIndex(next)
    setValue(history[next])
    return true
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
    setHistoryIndex(null)
    if (sessionId) drafts.current.set(sessionId, '')
    onSend(
      text,
      selectedSkills.map((skill) => skill.id)
    )
  }

  /** 选中一行：技能加入本轮选择，命令立即执行 */
  function pickEntry(entry: SlashEntry): void {
    if (entry.kind === 'skill') {
      toggleSelected(entry.skill.id)
      setValue('')
      setDismissed(true)
      return
    }

    if (entry.kind === 'plugin-command') {
      setValue('')
      setDismissed(true)
      void (async () => {
        const result = await runPluginCommand(entry.pluginCommand.name, '')
        if (result.message) showNotice(result.message)
      })()
      return
    }

    if (entry.command.usage) {
      setValue(`/${entry.command.name} `)
      setDismissed(false)
      return
    }

    setDismissed(true)
    void submitSlash(`/${entry.command.name}`)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.nativeEvent.isComposing) return

    if (menuOpen && entries.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((index) => (index + 1) % entries.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((index) => (index - 1 + entries.length) % entries.length)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        pickEntry(entries[activeIndex])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setDismissed(true)
        return
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        pickEntry(entries[activeIndex])
        return
      }
    }

    // 历史召回：已经在浏览历史时随时接管；否则只在光标位于首行时接管 ↑，
    // 免得抢走多行编辑里正常的上下移动
    if (!menuOpen && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const atStart = event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0
      const browsing = historyIndex !== null
      const takeOver =
        event.key === 'ArrowUp' ? browsing || atStart : browsing

      if (takeOver) {
        event.preventDefault()
        recallHistory(event.key === 'ArrowUp' ? -1 : 1)
        return
      }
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

        {menuOpen && (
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
              setHistoryIndex(null)
              // 每次输入都重新打开面板，Esc 关掉后继续输入还能再看到
              setDismissed(false)
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-fg-muted disabled:cursor-not-allowed"
          />

          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="命令面板"
              title="输入 / 查看可用命令与技能"
              onClick={() => setValue('/')}
              className={cn(
                'grid h-7 w-7 place-items-center rounded-md font-mono text-sm transition-colors',
                menuOpen ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:text-fg'
              )}
            >
              /
            </button>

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

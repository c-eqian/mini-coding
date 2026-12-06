import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent
} from 'react'
import { ArrowUp, FileText, Paperclip, Sparkles, Square, X } from 'lucide-react'
import type { WorkspaceEntry } from '@mini-coding/shared'
import { isImagePath } from '@mini-coding/shared'
import { ImageLightbox } from '@renderer/components/ui/ImageLightbox'
import { useChatStore } from '@renderer/stores/chat'
import { useLayoutStore } from '@renderer/stores/layout'
import { usePluginStore } from '@renderer/stores/plugin'
import { usePreviewStore } from '@renderer/stores/preview'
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
/** @ 面板里返回上级的伪条目 */
const PARENT_ENTRY: WorkspaceEntry = { path: '..', name: '..', directory: '', type: 'dir' }

/**
 * 待发送的图片。
 * ref 用来生成消息里的 markdown；preview 直接喂给 <img>，粘贴时是 object URL。
 */
interface PendingImage {
  ref: string
  preview: string
}

/** 待发送的文件引用；界面上显示文件名，发送时拼成 @path */
interface PendingFile {
  path: string
  name: string
}

/** 按会话保存的草稿：切走再回来输入内容与图片都还在 */
interface Draft {
  text: string
  images: PendingImage[]
  files: PendingFile[]
}

/** 输入区：Enter 发送，Shift + Enter 换行；以 / 开头时打开命令与技能面板 */
export function Composer({ disabled, streaming, placeholder, onSend, onStop }: ComposerProps) {
  const sessionId = useChatStore((state) => state.sessionId)
  const permissionMode = useChatStore((state) => state.permissionMode)
  const setPermissionMode = useChatStore((state) => state.setPermissionMode)

  const [value, setValue] = useState('')
  /** 待发送的图片；不写进输入框文本，避免一长串路径 */
  const [images, setImages] = useState<PendingImage[]>([])
  /** 待发送的文件引用；以 chip 展示，发送时再拼成 @path */
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([])
  /** 正在放大预览的那张图；null 表示没打开 */
  const [previewImage, setPreviewImage] = useState<PendingImage | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  /** 正在浏览的历史输入下标；null 表示没在浏览。只影响交互，不必触发渲染 */
  const historyRef = useRef<number | null>(null)

  const areaRef = useRef<HTMLTextAreaElement>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 按会话保存的草稿：切走再回来内容与图片还在 */
  const drafts = useRef(new Map<string, Draft>())
  /** 开始翻历史之前输入框里的内容，翻回底部时还原它 */
  const draftBeforeHistory = useRef('')
  const previousSession = useRef<string | null>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const imagesRef = useRef(images)
  imagesRef.current = images
  const pendingFilesRef = useRef(pendingFiles)
  pendingFilesRef.current = pendingFiles
  /** 为放附件临时建会话时置位，跳过切换会话时的草稿搬运 */
  const keepStateOnSessionChange = useRef(false)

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

  // 有会话时严格按会话所属项目查；还没开始会话时才用左侧选中的项目
  const sessionProjectId = useChatStore((state) => state.projectId)
  const activeProjectId = useProjectStore((state) => state.activeProjectId)
  const targetProjectId = sessionId ? sessionProjectId : activeProjectId
  const projectPath = useProjectStore((state) => {
    if (!targetProjectId) return null
    return state.projects.find((item) => item.id === targetProjectId)?.path ?? null
  })
  const openPreview = usePreviewStore((state) => state.open)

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

  /** 输入框末尾的 @ 引用；支持 @path 与 @"带空格的路径" */
  const fileToken = useMemo(() => {
    const match = /(^|\s)@(?:"([^"]*)"?|([^\s@]*))$/.exec(value)
    if (!match) return null
    return { query: match[2] ?? match[3], start: match.index + match[1].length }
  }, [value])
  const fileQuery = fileToken?.query ?? ''
  const fileOpen = !slashOpen && fileToken !== null && !dismissed
  // 有 / 时按目录浏览，否则按全仓模糊搜索
  const slashAt = fileQuery.lastIndexOf('/')
  const fileDir = slashAt >= 0 ? fileQuery.slice(0, slashAt + 1) : ''
  const fileName = slashAt >= 0 ? fileQuery.slice(slashAt + 1) : fileQuery

  const [fileEntries, setFileEntries] = useState<WorkspaceEntry[]>([])
  const [entriesLoading, setEntriesLoading] = useState(false)
  const menuEntries = fileDir ? [PARENT_ENTRY, ...fileEntries] : fileEntries

  useEffect(() => {
    if (!fileOpen || !projectPath) {
      setFileEntries([])
      setEntriesLoading(false)
      return
    }

    let cancelled = false
    setEntriesLoading(true)

    const timer = setTimeout(() => {
      const listing = fileDir
        ? window.api.workspace.listEntries({
            projectPath,
            dir: fileDir,
            query: fileName || undefined,
            limit: 50
          })
        : fileName
          ? window.api.workspace.searchEntries({ projectPath, query: fileName, limit: 20 })
          : window.api.workspace.listEntries({ projectPath, dir: '', limit: 50 })

      void listing
        .then((list) => {
          if (!cancelled) setFileEntries(list)
        })
        .catch(() => {
          // 索引读不到时当作没有匹配，不打断输入
          if (!cancelled) setFileEntries([])
        })
        .finally(() => {
          if (!cancelled) setEntriesLoading(false)
        })
    }, FILE_SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [fileOpen, projectPath, fileDir, fileName])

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
        // 第一次往上翻时把输入框现有内容记下来，以 DOM 为准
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

    // 为放附件刚建的会话：内容本来就在，别清空
    if (keepStateOnSessionChange.current) {
      keepStateOnSessionChange.current = false
      previousSession.current = sessionId
      return
    }

    // 预览地址随草稿一起留着：切回来还要能看到缩略图，不能在此时释放
    if (previous) {
      drafts.current.set(previous, {
        text: valueRef.current,
        images: imagesRef.current,
        files: pendingFilesRef.current
      })
    }

    const draft = sessionId ? drafts.current.get(sessionId) : null
    setValue(draft?.text ?? '')
    setImages(draft?.images ?? [])
    setPendingFiles(draft?.files ?? [])
    setPreviewImage(null)
    historyRef.current = null
    previousSession.current = sessionId
  }, [sessionId])

  // 只有组件卸载时才算彻底不要了；草稿清空时会单独释放
  useEffect(
    () => () => {
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.preview))
      drafts.current.forEach((draft) =>
        draft.images.forEach((image) => URL.revokeObjectURL(image.preview))
      )
    },
    []
  )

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

  // 只有附件、没有文字时也能发
  const canSend =
    !disabled &&
    !streaming &&
    (value.trim().length > 0 || images.length > 0 || pendingFiles.length > 0)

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

  /** 图片进缩略图列表，其它文件进 chip 列表 */
  async function insertAttachment(): Promise<void> {
    const picked = await window.api.file.pick()
    if (!picked) return

    const isImage = isImagePath(picked.path)

    // 附件按会话存放，图片没有会话就无处落盘，先建一个
    if (isImage && !useChatStore.getState().sessionId) {
      keepStateOnSessionChange.current = true
      try {
        await useProjectStore.getState().startSession()
      } catch {
        keepStateOnSessionChange.current = false
      }
    }

    // 上面的 sessionId 是旧闭包值，重新取
    const targetSession = useChatStore.getState().sessionId

    if (isImage && targetSession) {
      const saved = await window.api.attachment
        .save({ sessionId: targetSession, path: picked.path })
        .catch(() => null)

      if (!saved) {
        showNotice('图片添加失败')
        return
      }

      // 选中的是磁盘上的文件，预览直接用原路径
      const preview = await window.api.file
        .preview({ path: picked.path })
        .then((result) => result.url ?? result.dataUrl ?? '')
        .catch(() => '')
      setImages((list) => [...list, { ref: saved.ref, preview }])
      setDismissed(true)
      areaRef.current?.focus()
      return
    }

    // 非图片与 @ 面板一致：只显示文件名，发送时才拼成引用
    const name = picked.path.split(/[\\/]/).pop() ?? picked.path
    setPendingFiles((list) =>
      list.some((file) => file.path === picked.path)
        ? list
        : [...list, { path: picked.path, name }]
    )
    setDismissed(true)
    areaRef.current?.focus()
  }

  /**
   * 粘贴图片：剪贴板里是内存 bitmap，没有路径，走字节通道存进附件目录。
   * 存好后只往待发送列表里放一张缩略图，不往输入框写路径。
   * 只有确实带着图片时才拦下默认行为，否则纯文字粘贴会被吃掉。
   */
  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>): void {
    const items = event.clipboardData?.items
    if (!items) return

    const files = [...items]
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null)
    if (files.length === 0) return

    event.preventDefault()

    if (!sessionId) {
      showNotice('开始对话后才能粘贴图片')
      return
    }

    const current = sessionId

    void (async () => {
      for (const file of files) {
        const saved = await saveImageFile(current, file)
        if (!saved) {
          showNotice('图片粘贴失败')
          continue
        }

        // 预览直接用 object URL，不必再走一次 IPC 读盘
        setImages((list) => [...list, { ref: saved.ref, preview: URL.createObjectURL(file) }])
        setDismissed(true)
      }

      areaRef.current?.focus()
    })()
  }

  /** 把一张图片存进附件目录；失败返回 null */
  async function saveImageFile(
    targetSession: string,
    file: File
  ): Promise<{ ref: string; markdown: string } | null> {
    return file
      .arrayBuffer()
      .then((buffer) =>
        window.api.attachment.saveBytes({
          sessionId: targetSession,
          bytes: new Uint8Array(buffer),
          mimeType: file.type
        })
      )
      .catch(() => null)
  }

  /** 从待发送列表里移除一张图片；预览地址同时释放 */
  function removeImage(ref: string): void {
    // 正在放大看的就是它时先关掉，否则预览会指向已释放的地址
    setPreviewImage((current) => (current?.ref === ref ? null : current))

    setImages((list) => {
      const target = list.find((image) => image.ref === ref)
      if (target) URL.revokeObjectURL(target.preview)
      return list.filter((image) => image.ref !== ref)
    })
  }

  /** 从待发送列表里移除一个文件引用 */
  function removeFile(path: string): void {
    setPendingFiles((list) => list.filter((file) => file.path !== path))
  }

  function submit(): void {
    const text = value.trim()
    // 只有文件或图片没有文字时也允许发送
    if (!text && images.length === 0 && pendingFiles.length === 0) return

    // 带附件时一律按普通消息走，不当作斜杠命令
    if (!images.length && !pendingFiles.length && text.startsWith('/')) {
      setDismissed(true)
      void submitSlash(text)
      return
    }

    if (!canSend) return

    // 文件和图片在界面上是 chip / 缩略图，发出去时再拼成引用写进消息正文
    const fileRefs = pendingFiles.map((file) =>
      /\s/.test(file.path) ? `@"${file.path}"` : `@${file.path}`
    )
    const prompt = [text, ...fileRefs, ...images.map((image) => `![图片](${image.ref})`)]
      .filter(Boolean)
      .join(' ')

    images.forEach((image) => URL.revokeObjectURL(image.preview))
    setPreviewImage(null)
    setImages([])
    setPendingFiles([])
    setValue('')
    historyRef.current = null
    if (sessionId) drafts.current.set(sessionId, { text: '', images: [], files: [] })
    onSend(prompt, selectedSkills.map((skill) => skill.id))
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

  /** 把 @ 后面的内容替换成新的 token */
  function replaceFileToken(token: string): void {
    if (!fileToken) return
    setValue(`${valueRef.current.slice(0, fileToken.start)}${token}`)
    setDismissed(false)
    setActiveIndex(0)
    areaRef.current?.focus()
  }

  function parentOf(dir: string): string {
    const trimmed = dir.endsWith('/') ? dir.slice(0, -1) : dir
    const slash = trimmed.lastIndexOf('/')
    return slash === -1 ? '' : trimmed.slice(0, slash + 1)
  }

  /** 目录 token；带空格时用未闭合的引号，继续输入仍能识别 */
  function dirToken(dir: string): string {
    return /\s/.test(dir) ? `@"${dir}` : `@${dir}`
  }

  /** 选中条目：目录进入下一层，文件插入引用 */
  function pickFileEntry(entry: WorkspaceEntry): void {
    if (!fileToken) return

    if (entry.path === PARENT_ENTRY.path) {
      const parent = parentOf(fileDir)
      replaceFileToken(parent ? dirToken(parent) : '@')
      return
    }

    if (entry.type === 'dir') {
      replaceFileToken(dirToken(entry.path))
      return
    }

    // 选中文件转成 chip：从输入框里去掉 @token，正文只保留文件名
    setValue(valueRef.current.slice(0, fileToken.start).replace(/\s+$/, ''))
    setPendingFiles((list) =>
      list.some((file) => file.path === entry.path)
        ? list
        : [...list, { path: entry.path, name: entry.name }]
    )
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
    if (fileOpen && handleMenuKey(event, menuEntries.length, (index) => pickFileEntry(menuEntries[index]))) return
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
      <ImageLightbox
        src={previewImage?.preview ?? null}
        alt="图片预览"
        onClose={() => setPreviewImage(null)}
      />

      <div className="relative mx-auto max-w-4xl">
        {notice && (
          <p className="mb-2 truncate rounded-md border border-border bg-overlay px-2 py-1 text-meta text-fg-muted">
            {notice}
          </p>
        )}

        {fileOpen && (
          <FileMenu
            entries={menuEntries}
            activeIndex={activeIndex}
            emptyHint={
              !projectPath
                ? '先在左侧添加并选择一个项目'
                : entriesLoading
                  ? '正在读取…'
                  : fileDir
                    ? '空目录或没有匹配'
                    : '没有匹配的文件'
            }
            onPick={pickFileEntry}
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
          {pendingFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {pendingFiles.map((file) => (
                <span
                  key={file.path}
                  title={file.path}
                  className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-meta text-fg-muted"
                >
                  <button
                    type="button"
                    aria-label="预览文件"
                    title="点击预览"
                    onClick={() => openPreview(file.path, projectPath)}
                    className="flex min-w-0 items-center gap-1 transition-colors hover:text-fg"
                  >
                    <FileText size={11} className="shrink-0" />
                    <span className="max-w-[12rem] truncate">{file.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="移除文件"
                    title="移除文件"
                    onClick={() => removeFile(file.path)}
                    className="grid h-3.5 w-3.5 place-items-center rounded-full transition-colors hover:bg-surface-hover hover:text-fg"
                  >
                    <X size={9} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {images.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {images.map((image) => (
                <div
                  key={image.ref}
                  className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-border bg-surface"
                >
                  {/* 点击放大预览；删除按钮独立于它，避免按钮嵌套 */}
                  <button
                    type="button"
                    aria-label="预览图片"
                    title="点击预览"
                    onClick={() => setPreviewImage(image)}
                    className="block h-full w-full transition-opacity hover:opacity-80"
                  >
                    <img
                      src={image.preview}
                      alt="待发送的图片"
                      className="h-full w-full object-cover"
                    />
                  </button>

                  <button
                    type="button"
                    aria-label="移除图片"
                    title="移除图片"
                    onClick={() => removeImage(image.ref)}
                    className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-black/70 text-white transition-colors hover:bg-black/90"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {selectedSkills.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {selectedSkills.map((skill) => (
                <span
                  key={skill.id}
                  className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-meta text-fg-muted"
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
            onPaste={handlePaste}
            placeholder={placeholder}
            className="w-full resize-none bg-transparent text-body outline-none placeholder:text-fg-muted disabled:cursor-not-allowed"
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                disabled={disabled}
                aria-label="添加附件"
                title="添加附件（图片或文件）"
                onClick={() => void insertAttachment()}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-fg-muted transition-colors hover:text-fg disabled:opacity-50"
              >
                <Paperclip size={14} />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <PermissionModeSwitcher />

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

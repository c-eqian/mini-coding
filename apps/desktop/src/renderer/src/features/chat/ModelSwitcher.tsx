import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Cpu, Search } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { useModelConfigStore } from '@renderer/stores/modelConfig'

/** 面板里的一行：某个连接下的某个模型 */
interface ModelEntry {
  configId: string
  configLabel: string
  name: string
  /** 连接和模型一起匹配，搜供应商名也能筛出它下面的全部模型 */
  haystack: string
}

/** 对话用的模型切换入口：按供应商分组列出各自可用的模型，支持搜索过滤 */
export function ModelSwitcher() {
  const configs = useModelConfigStore((state) => state.configs)
  const loadConfigs = useModelConfigStore((state) => state.load)
  const modelConfigId = useChatStore((state) => state.modelConfigId)
  const model = useChatStore((state) => state.model)
  const setModel = useChatStore((state) => state.setModel)

  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void loadConfigs()
  }, [loadConfigs])

  useEffect(() => {
    // 选择失效时回落到第一个连接及其默认模型
    if (configs.length === 0) return

    const current = configs.find((item) => item.id === modelConfigId)
    if (!current) {
      void setModel(configs[0].id, configs[0].model)
      return
    }
    if (!model || !current.models.includes(model)) {
      void setModel(current.id, current.model)
    }
  }, [configs, modelConfigId, model, setModel])

  // 点击面板外部时收起
  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent): void {
      if (containerRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open])

  // 打开时清空搜索，并聚焦到搜索框
  useEffect(() => {
    if (!open) return
    setKeyword('')
    setActiveIndex(0)
    // 等面板挂载后再聚焦
    requestAnimationFrame(() => searchRef.current?.focus())
  }, [open])

  const entries = useMemo<ModelEntry[]>(
    () =>
      configs.flatMap((config) =>
        config.models.map((name) => ({
          configId: config.id,
          configLabel: config.label,
          name,
          haystack: `${config.label} ${name}`.toLowerCase()
        }))
      ),
    [configs]
  )

  const matched = useMemo(() => {
    const key = keyword.trim().toLowerCase()
    if (!key) return entries
    return entries.filter((entry) => entry.haystack.includes(key))
  }, [entries, keyword])

  // 过滤后按供应商分组，保持原有顺序
  const groups = useMemo(() => {
    const list: { label: string; items: ModelEntry[] }[] = []
    for (const entry of matched) {
      const last = list[list.length - 1]
      if (last && last.label === entry.configLabel) last.items.push(entry)
      else list.push({ label: entry.configLabel, items: [entry] })
    }
    return list
  }, [matched])

  // 键盘选择落在扁平列表上，分组只是展示
  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(0, matched.length - 1)))
  }, [matched.length])

  function choose(entry: ModelEntry): void {
    void setModel(entry.configId, entry.name)
    setOpen(false)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, matched.length - 1))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const target = matched[activeIndex]
      if (target) choose(target)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    }
  }

  if (configs.length === 0) {
    return (
      <span className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1 text-body-sm text-fg-muted">
        <Cpu size={12} />
        未配置模型
      </span>
    )
  }

  // 分组渲染时要知道这一项在扁平列表里的位置，用于高亮
  const indexOf = new Map(matched.map((entry, index) => [`${entry.configId}:${entry.name}`, index]))

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="切换模型"
        aria-expanded={open}
        className="flex max-w-[220px] items-center gap-1.5 rounded-md border border-border px-2 py-1 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
      >
        <Cpu size={12} className="shrink-0" />
        <span className="truncate font-mono text-fg">{model ?? '未选择'}</span>
        <ChevronDown size={12} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full z-50 mt-1 w-[300px] overflow-hidden rounded-card border border-border bg-overlay shadow-xl"
        >
          <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-1.5">
            <Search size={12} className="shrink-0 text-fg-muted" />
            <input
              ref={searchRef}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="搜索模型或供应商"
              aria-label="搜索模型"
              className="min-w-0 flex-1 bg-transparent text-body-sm outline-none placeholder:text-fg-muted"
            />
          </div>

          <div role="listbox" aria-label="模型列表" className="max-h-[360px] overflow-y-auto py-1">
            {groups.length === 0 ? (
              <p className="px-3 py-4 text-center text-body-sm text-fg-muted">没有匹配的模型</p>
            ) : (
              groups.map((group) => (
                <div key={group.label}>
                  <p className="px-3 py-1.5 text-meta uppercase tracking-wide text-fg-muted">
                    {group.label}
                  </p>

                  {group.items.map((entry) => {
                    const index = indexOf.get(`${entry.configId}:${entry.name}`) ?? 0
                    const selected = entry.configId === modelConfigId && entry.name === model
                    const hovered = index === activeIndex

                    return (
                      <button
                        key={`${entry.configId}:${entry.name}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => choose(entry)}
                        className={cn(
                          'flex w-full items-center gap-2 px-3 py-1.5 text-left text-body-sm transition-colors',
                          selected
                            ? 'bg-primary/15 text-fg'
                            : hovered
                              ? 'bg-surface-hover text-fg'
                              : 'text-fg-muted hover:bg-surface-hover hover:text-fg'
                        )}
                      >
                        <Check
                          size={11}
                          className={cn('shrink-0', selected ? 'opacity-100' : 'opacity-0')}
                        />
                        <span className="min-w-0 flex-1 truncate font-mono">{entry.name}</span>
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

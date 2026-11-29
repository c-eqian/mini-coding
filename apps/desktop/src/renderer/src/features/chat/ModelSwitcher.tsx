import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Cpu } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useChatStore } from '@renderer/stores/chat'
import { useModelConfigStore } from '@renderer/stores/modelConfig'

/** 对话用的模型切换入口：按供应商分组列出各自可用的模型 */
export function ModelSwitcher() {
  const configs = useModelConfigStore((state) => state.configs)
  const loadConfigs = useModelConfigStore((state) => state.load)
  const modelConfigId = useChatStore((state) => state.modelConfigId)
  const model = useChatStore((state) => state.model)
  const setModel = useChatStore((state) => state.setModel)

  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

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

  if (configs.length === 0) {
    return (
      <span className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1 text-body-sm text-fg-muted">
        <Cpu size={12} />
        未配置模型
      </span>
    )
  }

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
          role="listbox"
          aria-label="模型列表"
          className="absolute right-0 top-full z-50 mt-1 max-h-[420px] w-[300px] overflow-y-auto rounded-card border border-border bg-overlay py-1 shadow-xl"
        >
          {configs.map((config) => (
            <div key={config.id}>
              <p className="px-3 py-1.5 text-meta uppercase tracking-wide text-fg-muted">
                {config.label}
              </p>

              {config.models.map((name) => {
                const active = config.id === modelConfigId && name === model
                return (
                  <button
                    key={`${config.id}:${name}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      void setModel(config.id, name)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 px-3 py-1.5 text-left text-body-sm transition-colors',
                      active
                        ? 'bg-primary/15 text-fg'
                        : 'text-fg-muted hover:bg-surface-hover hover:text-fg'
                    )}
                  >
                    <Check
                      size={11}
                      className={cn('shrink-0', active ? 'opacity-100' : 'opacity-0')}
                    />
                    <span className="min-w-0 flex-1 truncate font-mono">{name}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

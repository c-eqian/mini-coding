import { useEffect, useState, type ReactElement } from 'react'
import { motion } from 'framer-motion'
import {
  Brain,
  ChartColumn,
  Cpu,
  Info,
  Maximize2,
  Minimize2,
  Palette,
  Puzzle,
  SlidersHorizontal,
  Sparkles,
  X,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useLayoutStore, type SettingsTabId } from '@renderer/stores/layout'
import { AboutSettings } from './AboutSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { GeneralSettings } from './GeneralSettings'
import { MemorySettings } from './MemorySettings'
import { ModelSettings } from './ModelSettings'
import { PluginSettings } from './PluginSettings'
import { SkillSettings } from './SkillSettings'
import { UsageSettings } from './UsageSettings'

const SETTINGS_TABS: { id: SettingsTabId; label: string; icon: LucideIcon }[] = [
  { id: 'general', label: '通用', icon: SlidersHorizontal },
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'models', label: '模型', icon: Cpu },
  { id: 'plugins', label: '插件', icon: Puzzle },
  { id: 'skills', label: '技能', icon: Sparkles },
  { id: 'memory', label: '记忆', icon: Brain },
  { id: 'usage', label: '用量', icon: ChartColumn },
  { id: 'about', label: '关于', icon: Info }
]

/** 已经接入内容的分区 */
const TAB_CONTENT: Partial<Record<SettingsTabId, ReactElement>> = {
  general: <GeneralSettings />,
  appearance: <AppearanceSettings />,
  models: <ModelSettings />,
  plugins: <PluginSettings />,
  skills: <SkillSettings />,
  memory: <MemorySettings />,
  usage: <UsageSettings />,
  about: <AboutSettings />
}

/** 设置弹窗：居中对话框，左侧分区、右侧内容，可切换全屏 */
export function SettingsPanel() {
  // 从状态栏的入口进来时可以指定分区，普通打开则回到默认分区
  const [activeTab, setActiveTab] = useState<SettingsTabId>(
    () => useLayoutStore.getState().settingsTab ?? 'general'
  )
  const [fullscreen, setFullscreen] = useState(false)
  const toggleSettings = useLayoutStore((state) => state.toggleSettings)

  // Esc 关闭，与全屏切换一起构成基本的弹窗体验
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') toggleSettings()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleSettings])

  return (
    // 弹窗挂在三栏布局里，但那块区域不含标题栏与状态栏，
    // 这里用 fixed 让它连同遮罩一起覆盖整个窗口
    <div className="fixed inset-0 z-30 flex items-center justify-center p-8">
      <div
        data-testid="settings-overlay"
        className="absolute inset-0 bg-black/40"
        onClick={toggleSettings}
        aria-hidden="true"
      />

      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className={cn(
          'relative z-10 flex min-h-0 flex-col overflow-hidden rounded-card border border-border bg-overlay shadow-2xl',
          fullscreen ? 'h-full w-full' : 'h-[560px] max-h-full w-[860px] max-w-full'
        )}
      >
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
          <span className="text-sm font-medium">设置</span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={fullscreen ? '退出全屏' : '全屏'}
              title={fullscreen ? '退出全屏' : '全屏'}
              onClick={() => setFullscreen((value) => !value)}
              className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            <button
              type="button"
              aria-label="关闭设置"
              title="关闭设置"
              onClick={toggleSettings}
              className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              <X size={14} />
            </button>
          </div>
        </header>

        {/* 左侧分区、右侧内容：tab 多了之后竖排更好扫读 */}
        <div className="flex min-h-0 flex-1">
          <nav
            role="tablist"
            aria-label="设置分区"
            aria-orientation="vertical"
            className="flex w-[150px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2"
          >
            {SETTINGS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                  activeTab === tab.id
                    ? 'bg-surface-hover text-fg'
                    : 'text-fg-muted hover:bg-surface-hover/60 hover:text-fg'
                )}
              >
                <tab.icon size={13} className="shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {TAB_CONTENT[activeTab] ?? <PlaceholderSettings tab={activeTab} />}
          </div>
        </div>
      </motion.section>
    </div>
  )
}

/** 尚未接入的设置页占位 */
function PlaceholderSettings({ tab }: { tab: SettingsTabId }) {
  const label = SETTINGS_TABS.find((item) => item.id === tab)?.label ?? ''

  return (
    <p className="text-xs leading-relaxed text-fg-muted">「{label}」设置将在后续里程碑接入。</p>
  )
}

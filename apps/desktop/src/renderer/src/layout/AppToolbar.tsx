import { useEffect, useRef } from 'react'
import { GitBranch, Moon, PanelLeft, Settings, Sun } from 'lucide-react'
import { DEFAULT_THEME_ID, LIGHT_THEME_ID } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useAppearanceStore } from '@renderer/stores/appearance'
import { useChatStore } from '@renderer/stores/chat'
import { useGitStore } from '@renderer/stores/git'
import { useLayoutStore } from '@renderer/stores/layout'
import { useProjectStore } from '@renderer/stores/project'

const BUTTON_BASE =
  'flex h-6 items-center justify-center gap-1 rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg'

/**
 * 对话区标题栏右侧的工具组，排在模型下拉之后。
 * 改动入口、主题、左栏与设置都集中在这里，底部状态栏只留信息。
 */
export function AppToolbar() {
  const { sidebarVisible, changesVisible, toggleSidebar, toggleSettings, toggleChanges } =
    useLayoutStore()

  const themeId = useAppearanceStore((state) => state.themeId)
  const themes = useAppearanceStore((state) => state.themes)
  const setTheme = useAppearanceStore((state) => state.setTheme)

  const projects = useProjectStore((state) => state.projects)
  const activeProjectId = useProjectStore((state) => state.activeProjectId)
  const streaming = useChatStore((state) => state.draft !== null)

  const gitState = useGitStore((state) => state.state)
  const refreshGit = useGitStore((state) => state.refresh)

  const projectPath = projects.find((item) => item.id === activeProjectId)?.path ?? null

  // 仓库概况跟着项目走
  useEffect(() => {
    void refreshGit(projectPath)
  }, [projectPath, refreshGit])

  // 一轮生成结束后刷新一次：工具可能刚改过工作区的文件
  const wasStreaming = useRef(false)
  useEffect(() => {
    if (wasStreaming.current && !streaming) void refreshGit(projectPath)
    wasStreaming.current = streaming
  }, [streaming, projectPath, refreshGit])

  // 深浅切换在深空与日光之间来回，其余主题请到设置的外观页选
  const dark = (themes.find((item) => item.id === themeId)?.appearance ?? 'dark') === 'dark'

  // 同一个文件可能同时有暂存与未暂存的改动，按路径去重
  const changedFiles = new Set([
    ...(gitState?.staged ?? []).map((file) => file.path),
    ...(gitState?.unstaged ?? []).map((file) => file.path)
  ]).size

  return (
    <div className="flex min-w-0 items-center gap-0.5">
      {gitState?.isRepo && (
        <button
          type="button"
          aria-label="查看改动"
          title={`${gitState.branch ?? ''}${changedFiles > 0 ? ` · ${changedFiles} 处改动` : ' · 没有改动'}`}
          onClick={toggleChanges}
          className={cn(BUTTON_BASE, 'px-1.5', changesVisible && 'bg-surface-hover text-fg')}
        >
          <GitBranch size={13} />
          {changedFiles > 0 && <span className="text-[11px]">{changedFiles}</span>}
        </button>
      )}

      <ToolbarButton
        label={dark ? '切换到浅色主题' : '切换到深色主题'}
        onClick={() => void setTheme(dark ? LIGHT_THEME_ID : DEFAULT_THEME_ID)}
      >
        {dark ? <Moon size={13} /> : <Sun size={13} />}
      </ToolbarButton>

      <ToolbarButton
        label={sidebarVisible ? '收起左侧栏' : '展开左侧栏'}
        active={sidebarVisible}
        onClick={toggleSidebar}
      >
        <PanelLeft size={13} />
      </ToolbarButton>

      <ToolbarButton label="设置" onClick={toggleSettings}>
        <Settings size={13} />
      </ToolbarButton>
    </div>
  )
}

interface ToolbarButtonProps {
  label: string
  active?: boolean
  onClick: () => void
  children: React.ReactNode
}

function ToolbarButton({ label, active, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(BUTTON_BASE, 'w-6 shrink-0', active && 'text-fg')}
    >
      {children}
    </button>
  )
}

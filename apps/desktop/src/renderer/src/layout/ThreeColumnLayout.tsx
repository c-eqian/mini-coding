import { AnimatePresence, motion } from 'framer-motion'
import { ChatPanel } from '@renderer/features/chat/ChatPanel'
import { ChangesPanel } from '@renderer/features/git/ChangesPanel'
import { PreviewPanel } from '@renderer/features/preview/PreviewPanel'
import { SessionSidebar } from '@renderer/features/sessions/SessionSidebar'
import { SettingsPanel } from '@renderer/features/settings/SettingsPanel'
import { useLayoutStore } from '@renderer/stores/layout'
import { usePreviewStore } from '@renderer/stores/preview'

const SIDEBAR_WIDTH = 264

/** 主区域布局：左侧项目 / 会话，中间对话；右侧按需出现改动或预览，设置以弹窗呈现 */
export function ThreeColumnLayout() {
  const { sidebarVisible, settingsVisible, changesVisible } = useLayoutStore()
  const previewPath = usePreviewStore((state) => state.path)

  return (
    <div className="relative flex min-h-0 flex-1">
      <CollapsibleSide visible={sidebarVisible} width={SIDEBAR_WIDTH} label="会话列表">
        <SessionSidebar />
      </CollapsibleSide>

      <main className="flex min-w-0 flex-1 flex-col">
        <ChatPanel />
      </main>

      {/* 右侧只有一个位置：打开改动面板时它先占，关掉后预览再回来 */}
      <AnimatePresence>
        {changesVisible ? (
          <ChangesPanel key="changes" />
        ) : previewPath ? (
          <PreviewPanel key="preview" />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>{settingsVisible && <SettingsPanel />}</AnimatePresence>
    </div>
  )
}

interface CollapsibleSideProps {
  visible: boolean
  width: number
  label: string
  children: React.ReactNode
}

/** 可折叠侧栏：以宽度动画实现开合，内部内容保持固定宽度 */
function CollapsibleSide({ visible, width, label, children }: CollapsibleSideProps) {
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.aside
          role="complementary"
          aria-label={label}
          initial={{ width: 0, opacity: 0 }}
          animate={{ width, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="shrink-0 overflow-hidden border-r border-border bg-surface-raised"
        >
          <div className="h-full" style={{ width }}>
            {children}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}

import { useEffect, useState } from 'react'
import { FolderOpen, Loader2 } from 'lucide-react'
import type { AppInfo } from '@mini-coding/shared'
import { SHORTCUTS } from '@renderer/lib/shortcuts'
import { useChatStore } from '@renderer/stores/chat'

/** 设置页「关于」tab：只放信息（版本、构建、数据目录位置、快捷键），不放任何开关 */
export function AboutSettings() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [failed, setFailed] = useState(false)
  const draft = useChatStore((state) => state.draft)

  useEffect(() => {
    window.api.app
      .info()
      .then(setInfo)
      .catch(() => setFailed(true))
  }, [])

  if (failed) {
    return (
      <p className="py-12 text-center text-xs text-fg-muted">读取失败，重新打开设置页再试一次。</p>
    )
  }

  if (!info) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-xs text-fg-muted">
        <Loader2 size={14} className="animate-spin" />
        正在读取…
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-border bg-surface p-3">
        <p className="text-sm">
          {info.name} <span className="text-fg-muted">{info.version}</span>
        </p>
        <p className="mt-0.5 text-xs text-fg-muted">Agent 桌面应用。要求不高——它干活，我点头。</p>
      </section>

      <section className="space-y-1.5">
        <p className="text-xs text-fg-muted">构建</p>
        <DefinitionRow label="Electron" value={info.electron} />
        <DefinitionRow label="Chromium" value={info.chrome} />
        <DefinitionRow label="Node" value={info.node} />
        <DefinitionRow label="平台" value={info.platform} />
        <div className="flex items-center gap-2 text-[11px] text-fg-muted">
          <span className="w-16 shrink-0">数据目录</span>
          <span className="min-w-0 flex-1 truncate font-mono" title={info.userDataPath}>
            {info.userDataPath}
          </span>
          <button
            type="button"
            aria-label="打开数据目录"
            title="在文件管理器里打开"
            onClick={() => void window.api.app.revealData()}
            className="shrink-0 text-fg-muted transition-colors hover:text-fg"
          >
            <FolderOpen size={12} />
          </button>
        </div>
        <p className="pl-[72px] text-[11px] text-fg-muted/80">
          换了目录之后数据不会自动搬；想改位置或复制现有数据，去「通用」里的数据保存位置。
        </p>
      </section>

      <section className="space-y-1.5">
        <p className="text-xs text-fg-muted">快捷键</p>
        <table className="w-full text-[11px]">
          <tbody>
            {SHORTCUTS.map((shortcut) => (
              <tr key={shortcut.keys} className="border-b border-border/50 text-fg-muted last:border-0">
                <td className="w-52 py-1 font-mono">{shortcut.keys}</td>
                <td className="py-1">{shortcut.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="text-[11px] text-fg-muted">
        {draft ? '正在生成中，可以随时在输入框停止。' : '就绪。'}
      </p>
    </div>
  )
}

function DefinitionRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-fg-muted">
      <span className="w-16 shrink-0">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono">{value}</span>
    </div>
  )
}

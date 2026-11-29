import { useEffect, useState } from 'react'
import { FolderOpen, Loader2 } from 'lucide-react'
import type { AppInfo, UpdateState } from '@mini-coding/shared'
import { SHORTCUTS } from '@renderer/lib/shortcuts'
import { useChatStore } from '@renderer/stores/chat'

/** 设置页「关于」tab：只放信息（版本、构建、数据目录位置、快捷键），不放任何开关 */
export function AboutSettings() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [failed, setFailed] = useState(false)
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle', reason: null })
  const [checking, setChecking] = useState(false)
  /** 用户是否主动点过「检查更新」：后台静默不打扰，点了才给结论 */
  const [requested, setRequested] = useState(false)
  const draft = useChatStore((state) => state.draft)

  useEffect(() => {
    window.api.app
      .info()
      .then(setInfo)
      .catch(() => setFailed(true))
  }, [])

  // 先显示已知状态，别一进来就发请求；自动检查是主进程在后台静默做的
  useEffect(() => {
    void window.api.update.get().then(setUpdateState)
  }, [])

  async function checkUpdate(): Promise<void> {
    setRequested(true)
    setChecking(true)
    try {
      setUpdateState(await window.api.update.check())
    } finally {
      setChecking(false)
    }
  }

  if (failed) {
    return (
      <p className="py-12 text-center text-body-sm text-fg-muted">读取失败，请重新打开设置。</p>
    )
  }

  if (!info) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-body-sm text-fg-muted">
        <Loader2 size={14} className="animate-spin" />
        正在读取…
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-body">
            {info.name} <span className="text-fg-muted">{info.version}</span>
          </p>

          <button
            type="button"
            onClick={() => void checkUpdate()}
            disabled={checking}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2 py-1 text-meta text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-60"
          >
            {checking && <Loader2 size={11} className="animate-spin" />}
            {checking ? '检查中…' : '检查更新'}
          </button>
        </div>
        <p className="mt-0.5 text-body-sm text-fg-muted">Agent 桌面应用。要求不高——它干活，我点头。</p>
        <UpdateHint state={updateState} requested={requested} />
      </section>

      <section className="space-y-1.5">
        <p className="text-body-sm text-fg-muted">构建</p>
        <DefinitionRow label="Electron" value={info.electron} />
        <DefinitionRow label="Chromium" value={info.chrome} />
        <DefinitionRow label="Node" value={info.node} />
        <DefinitionRow label="平台" value={info.platform} />
        <div className="flex items-center gap-2 text-meta text-fg-muted">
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
        <p className="pl-[72px] text-meta text-fg-muted/80">改位置请去「通用」。</p>
      </section>

      <section className="space-y-1.5">
        <p className="text-body-sm text-fg-muted">快捷键</p>
        <table className="w-full text-meta">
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

      <p className="text-meta text-fg-muted">
        {draft ? '正在生成中，可以随时在输入框停止。' : '就绪。'}
      </p>
    </div>
  )
}

function DefinitionRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-meta text-fg-muted">
      <span className="w-16 shrink-0">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono">{value}</span>
    </div>
  )
}

/** 检查结果：后台静默查不出声，只有用户点了按钮才给一句结论 */
function UpdateHint({ state, requested }: { state: UpdateState; requested: boolean }) {
  if (state.status === 'checking') {
    return <p className="mt-1.5 text-meta text-fg-muted">正在检查…</p>
  }

  if (state.status === 'current') {
    return <p className="mt-1.5 text-meta text-fg-muted">已是最新版本。</p>
  }

  if (state.status === 'available') {
    return <p className="mt-1.5 text-meta text-amber-300">发现新版本 {state.version}。</p>
  }

  if (state.status === 'downloading') {
    return <p className="mt-1.5 text-meta text-fg-muted">正在下载 {state.percent}%…</p>
  }

  if (state.status === 'ready') {
    return (
      <p className="mt-1.5 text-meta text-fg-muted">{state.version} 已下载，重启后安装。</p>
    )
  }

  if (state.status === 'error') {
    return (
      <p className="mt-1.5 break-words text-meta text-amber-300">检查失败：{state.message}</p>
    )
  }

  // idle：没有可用的更新源。用户点过才说一句，后台检查保持安静
  return requested ? <p className="mt-1.5 text-meta text-fg-muted">暂时无法检查更新。</p> : null
}

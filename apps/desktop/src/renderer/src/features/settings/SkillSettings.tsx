import { useEffect, useState } from 'react'
import { FileArchive, FolderOpen, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react'
import type { SkillView } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useProjectStore } from '@renderer/stores/project'
import { useSkillStore } from '@renderer/stores/skill'

/** 设置页「技能」tab：管理全局与当前项目内的技能 */
export function SkillSettings() {
  const skills = useSkillStore((state) => state.skills)
  const loading = useSkillStore((state) => state.loading)
  const load = useSkillStore((state) => state.load)
  const importSkill = useSkillStore((state) => state.importSkill)
  const removeSkill = useSkillStore((state) => state.removeSkill)
  const setEnabled = useSkillStore((state) => state.setEnabled)
  const reveal = useSkillStore((state) => state.reveal)
  const error = useSkillStore((state) => state.error)

  const activeProjectPath = useProjectStore(
    (state) => state.projects.find((item) => item.id === state.activeProjectId)?.path ?? null
  )
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    void load(activeProjectPath)
  }, [load, activeProjectPath])

  async function handleImport(): Promise<void> {
    const result = await importSkill()
    if (!result) return
    setNotice(result.ok ? null : { kind: 'error', text: result.message ?? '导入失败' })
    await load(activeProjectPath)
  }

  async function handleImportZip(): Promise<void> {
    const result = await window.api.skill.importZip()
    if (!result) return
    setNotice(result.ok ? null : { kind: 'error', text: result.message ?? '导入失败' })
    await load(activeProjectPath)
  }

  /** 补回被删掉的内置技能；用户改过的不会被覆盖 */
  async function handleRestoreBuiltin(): Promise<void> {
    const restored = await window.api.skill.restoreBuiltin()
    setNotice({
      kind: 'ok',
      text: restored > 0 ? `已补回 ${restored} 个内置技能` : '内置技能都在，无需恢复'
    })
    await load(activeProjectPath)
  }

  async function handleRemove(skill: SkillView): Promise<void> {
    if (!window.confirm(`确定删除技能「${skill.name}」吗？目录会被一并删除。`)) return
    await removeSkill(skill.id)
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="flex items-center gap-2 break-all text-meta text-amber-400">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => void load(activeProjectPath)}
            className="shrink-0 rounded-md border border-border px-2 py-0.5 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            重试
          </button>
        </p>
      )}

      <div className="flex items-center justify-between">
        <p className="text-body-sm text-fg-muted">已加载 {skills.length} 个技能</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleImport()}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Upload size={12} />
            导入技能
          </button>
          <button
            type="button"
            aria-label="导入技能压缩包"
            title="导入技能压缩包"
            onClick={() => void handleImportZip()}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <FileArchive size={12} />
          </button>
          <button
            type="button"
            aria-label="恢复内置技能"
            title="恢复被删掉的内置技能"
            onClick={() => void handleRestoreBuiltin()}
            className="grid h-[30px] w-[30px] place-items-center rounded-md border border-border text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      {notice && (
        <p
          className={cn(
            'rounded-md border px-3 py-2 text-body-sm leading-relaxed',
            notice.kind === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-400'
              : 'border-border bg-surface text-fg-muted'
          )}
        >
          {notice.text}
        </p>
      )}

      {skills.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border py-10 text-center">
          <Sparkles size={18} className="text-fg-muted" />
          <p className="text-body">{loading ? '正在读取技能…' : '还没有技能'}</p>
          <p className="max-w-[320px] text-body-sm leading-relaxed text-fg-muted">
            带 SKILL.md 的目录，放在全局或项目内的 .mini-coding/skills。
          </p>
        </div>
      ) : (
        skills.map((skill) => (
          <SkillCard
            key={skill.id}
            skill={skill}
            onToggle={() => void setEnabled(skill.id, !skill.enabled)}
            onReveal={() => void reveal(skill.id)}
            onRemove={() => void handleRemove(skill)}
          />
        ))
      )}
    </div>
  )
}

interface SkillCardProps {
  skill: SkillView
  onToggle: () => void
  onReveal: () => void
  onRemove: () => void
}

function SkillCard({ skill, onToggle, onReveal, onRemove }: SkillCardProps) {
  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-body">{skill.name}</span>
            <span className="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted">
              {skill.origin ?? (skill.builtin ? '内置' : skill.source === 'global' ? '全局' : '项目')}
            </span>
          </div>
          <p className="mt-0.5 truncate text-body-sm text-fg-muted" title={skill.directory}>
            {skill.directory}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            role="switch"
            aria-checked={skill.enabled}
            aria-label={`${skill.enabled ? '停用' : '启用'}技能 ${skill.name}`}
            title={skill.enabled ? '已启用' : '已停用'}
            disabled={skill.error !== null}
            onClick={onToggle}
            className={cn(
              'relative h-4 w-8 rounded-full transition-colors disabled:opacity-40',
              skill.enabled ? 'bg-primary' : 'bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all',
                skill.enabled ? 'left-4' : 'left-0.5'
              )}
            />
          </button>

          <button
            type="button"
            aria-label={`打开技能目录 ${skill.name}`}
            title="打开所在目录"
            onClick={onReveal}
            className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <FolderOpen size={13} />
          </button>
          {/* 外部工具的技能目录归它自己管，这里只读，不给删除入口 */}
          {!skill.external && (
            <button
              type="button"
              aria-label={`删除技能 ${skill.name}`}
              title="删除"
              onClick={onRemove}
              className="grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-red-600 hover:text-white"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {skill.error ? (
        <p className="mt-2 text-body-sm leading-relaxed text-red-400">加载失败：{skill.error}</p>
      ) : (
        <>
          {skill.description && (
            <p className="mt-2 text-body-sm leading-relaxed text-fg-muted">{skill.description}</p>
          )}
          {skill.triggers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {skill.triggers.map((trigger) => (
                <span
                  key={trigger}
                  className="rounded bg-surface-hover px-1.5 py-0.5 text-meta text-fg-muted"
                >
                  {trigger}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

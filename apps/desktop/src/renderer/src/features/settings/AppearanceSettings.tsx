import { Upload, Trash2, X } from 'lucide-react'
import type { BackgroundFill, ThemeView } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { useAppearanceStore } from '@renderer/stores/appearance'

const FILL_OPTIONS: { value: BackgroundFill; label: string }[] = [
  { value: 'cover', label: '铺满' },
  { value: 'contain', label: '完整' },
  { value: 'repeat', label: '平铺' }
]

/** 设置页「外观」tab：选择主题、导入主题包、设置背景图片 */
export function AppearanceSettings() {
  const themes = useAppearanceStore((state) => state.themes)
  const themeId = useAppearanceStore((state) => state.themeId)
  const message = useAppearanceStore((state) => state.message)
  const setTheme = useAppearanceStore((state) => state.setTheme)
  const importTheme = useAppearanceStore((state) => state.importTheme)
  const removeTheme = useAppearanceStore((state) => state.removeTheme)
  const dismissMessage = useAppearanceStore((state) => state.dismissMessage)

  async function handleRemove(theme: ThemeView): Promise<void> {
    if (!window.confirm(`确定删除主题「${theme.name}」吗？`)) return
    await removeTheme(theme.id)
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="flex items-start justify-between gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-fg">
          <span className="min-w-0 break-words">{message}</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={dismissMessage}
            className="mt-0.5 shrink-0 text-fg-muted transition-colors hover:text-fg"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-medium text-fg-muted">主题</p>
          <button
            type="button"
            title="主题包是包含 id / name / appearance / tokens 的 JSON 文件"
            onClick={() => void importTheme()}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Upload size={12} />
            导入主题包
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {themes.map((theme) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              active={theme.id === themeId}
              onSelect={() => void setTheme(theme.id)}
              onRemove={() => void handleRemove(theme)}
            />
          ))}
        </div>
      </section>

      <ConversationSection />

      <BackgroundSection />
    </div>
  )
}

/** 对话里的展示开关 */
function ConversationSection() {
  const showReasoning = useAppearanceStore((state) => state.showReasoning)
  const setShowReasoning = useAppearanceStore((state) => state.setShowReasoning)

  return (
    <section>
      <p className="mb-2 text-xs font-medium text-fg-muted">对话</p>

      <label className="flex items-center justify-between gap-3">
        <span className="text-xs text-fg-muted">显示思考过程</span>
        <input
          type="checkbox"
          role="switch"
          aria-label="显示思考过程"
          checked={showReasoning}
          onChange={(event) => void setShowReasoning(event.target.checked)}
          className="h-4 w-4 accent-primary"
        />
      </label>
    </section>
  )
}

interface ThemeCardProps {
  theme: ThemeView
  active: boolean
  onSelect: () => void
  onRemove: () => void
}

function ThemeCard({ theme, active, onSelect, onRemove }: ThemeCardProps) {
  return (
    <div
      className={cn(
        'relative rounded-card border p-3 transition-colors',
        active ? 'border-primary' : 'border-border hover:bg-surface-hover'
      )}
    >
      <button type="button" onClick={onSelect} className="block w-full text-left">
        <span className="flex gap-1">
          {[theme.tokens.surface, theme.tokens.fg, theme.tokens.primary, theme.tokens.border].map(
            (token, index) => (
              <span
                // 同一主题里颜色可能重复，用下标兜底保证 key 唯一
                key={`${token}-${index}`}
                className="h-4 w-4 rounded-sm border border-border"
                style={{ backgroundColor: `hsl(${token})` }}
              />
            )
          )}
        </span>

        <span className="mt-2 block truncate text-sm">{theme.name}</span>
        <span className="block text-[11px] text-fg-muted">{theme.builtin ? '内置' : '导入'}</span>
      </button>

      {!theme.builtin && (
        <button
          type="button"
          aria-label={`删除主题 ${theme.name}`}
          title="删除"
          onClick={onRemove}
          className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-red-600 hover:text-white"
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  )
}

/** 背景图片与它的几个展示参数 */
function BackgroundSection() {
  const background = useAppearanceStore((state) => state.background)
  const dataUrl = useAppearanceStore((state) => state.backgroundDataUrl)
  const pickBackground = useAppearanceStore((state) => state.pickBackground)
  const clearBackground = useAppearanceStore((state) => state.clearBackground)
  const updateBackground = useAppearanceStore((state) => state.updateBackground)

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium text-fg-muted">背景图片</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void pickBackground()}
            className="rounded-md border border-border px-2.5 py-1.5 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            {dataUrl ? '更换图片' : '选择图片'}
          </button>
          {dataUrl && (
            <button
              type="button"
              onClick={() => void clearBackground()}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
            >
              移除
            </button>
          )}
        </div>
      </div>

      {!dataUrl ? (
        <p className="text-xs leading-relaxed text-fg-muted">
          支持 png / jpg / webp / gif / bmp / svg。
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={dataUrl}
              alt=""
              className="h-14 w-24 shrink-0 rounded-md border border-border object-cover"
            />
            <p className="min-w-0 truncate text-xs text-fg-muted" title={background.name ?? ''}>
              {background.name}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-xs text-fg-muted">铺满方式</span>
            <div className="flex gap-1">
              {FILL_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void updateBackground({ fill: option.value })}
                  className={cn(
                    'rounded-md border px-2 py-1 text-xs transition-colors',
                    background.fill === option.value
                      ? 'border-primary text-fg'
                      : 'border-border text-fg-muted hover:bg-surface-hover'
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <Slider
            label="模糊"
            value={background.blur}
            min={0}
            max={40}
            step={1}
            format={(value) => `${value} px`}
            onChange={(blur) => void updateBackground({ blur })}
          />
          <Slider
            label="不透明度"
            value={background.opacity}
            min={0.2}
            max={1}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(opacity) => void updateBackground({ opacity })}
          />
          <Slider
            label="遮罩"
            value={background.dim}
            min={0}
            max={0.9}
            step={0.05}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(dim) => void updateBackground({ dim })}
          />
        </div>
      )}
    </section>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (value: number) => string
  onChange: (value: number) => void
}

function Slider({ label, value, min, max, step, format, onChange }: SliderProps) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-xs text-fg-muted">{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-primary"
      />
      <span className="w-12 shrink-0 text-right text-xs text-fg-muted">{format(value)}</span>
    </label>
  )
}

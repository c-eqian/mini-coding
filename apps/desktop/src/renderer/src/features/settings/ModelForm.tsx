import { useState, type KeyboardEvent } from 'react'
import { Check, ListPlus, Loader2, PlugZap, Plus, Star, X } from 'lucide-react'
import type {
  ModelConfigView,
  ModelListResult,
  ProviderId,
  ProviderPreset,
  SaveModelConfigInput,
  TestResult
} from '@mini-coding/shared'
import { DEFAULT_CONTEXT_WINDOW } from '@mini-coding/shared'
import { cn } from '@renderer/lib/cn'
import { exactTokens, formatTokens } from '@renderer/lib/format'
import { useModelConfigStore } from '@renderer/stores/modelConfig'

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'done'; result: TestResult }

type ListState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; result: ModelListResult }

interface ModelFormProps {
  presets: ProviderPreset[]
  /** 传入表示编辑，为空表示新增 */
  initial: ModelConfigView | null
  onDone: () => void
}

/** 模型配置表单：一个供应商连接 + 它下面可用的模型清单 */
export function ModelForm({ presets, initial, onDone }: ModelFormProps) {
  const save = useModelConfigStore((state) => state.save)
  const runTest = useModelConfigStore((state) => state.test)
  const listModels = useModelConfigStore((state) => state.listModels)

  const [providerId, setProviderId] = useState<ProviderId>(initial?.providerId ?? presets[0].id)
  const [label, setLabel] = useState(initial?.label ?? '')
  const [baseUrl, setBaseUrl] = useState(
    initial?.baseUrl ?? presetOf(presets, initial?.providerId ?? presets[0].id).defaultBaseUrl
  )
  const [apiKey, setApiKey] = useState('')
  const [contextWindow, setContextWindow] = useState(
    initial?.contextWindow ? String(initial.contextWindow) : ''
  )
  const [models, setModels] = useState<string[]>(initial?.models ?? [])
  const [defaultModel, setDefaultModel] = useState(initial?.model ?? '')
  const [draftModel, setDraftModel] = useState('')
  const [testState, setTestState] = useState<TestState>({ status: 'idle' })
  const [listState, setListState] = useState<ListState>({ status: 'idle' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const preset = presetOf(presets, providerId)
  // 留空时的默认值
  const inferredWindow = DEFAULT_CONTEXT_WINDOW
  // 手填的窗口大小；填得不合法就当作没填
  const parsedWindow = Number(contextWindow)
  const contextWindowValue =
    contextWindow.trim() && Number.isFinite(parsedWindow) && parsedWindow >= 1000
      ? Math.round(parsedWindow)
      : undefined
  // 编辑已有配置且未重填密钥时，沿用已保存的那份；解不开的密钥不算就绪
  const keyReady = apiKey.length > 0 || Boolean(initial?.hasApiKey && !initial.apiKeyUnreadable)
  const canSubmit =
    label.trim().length > 0 &&
    baseUrl.trim().length > 0 &&
    models.length > 0 &&
    (!preset.requiresApiKey || keyReady)

  function handleProviderChange(next: ProviderId) {
    const nextPreset = presetOf(presets, next)
    setProviderId(next)
    // 地址还没被手工改过时，跟着供应商一起切换默认值
    if (baseUrl === preset.defaultBaseUrl) setBaseUrl(nextPreset.defaultBaseUrl)
    setTestState({ status: 'idle' })
    setListState({ status: 'idle' })
  }

  /** 写入清单并保证默认模型始终落在清单里 */
  function applyModels(next: string[], preferred?: string): void {
    setModels(next)
    if (next.length === 0) {
      setDefaultModel('')
      return
    }
    if (preferred && next.includes(preferred)) {
      setDefaultModel(preferred)
      return
    }
    if (!next.includes(defaultModel)) setDefaultModel(next[0])
  }

  function addModel(raw: string): void {
    const name = raw.trim()
    if (!name) return
    applyModels(models.includes(name) ? models : [...models, name], defaultModel || name)
    setDraftModel('')
  }

  function removeModel(name: string): void {
    applyModels(models.filter((item) => item !== name))
  }

  function handleAddKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    addModel(draftModel)
  }

  async function handleFetchModels() {
    setListState({ status: 'loading' })
    const result = await listModels({
      id: initial?.id,
      providerId,
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.length > 0 ? apiKey : undefined
    })

    // 拉取成功就用服务端的清单整体替换
    if (result.ok) {
      applyModels(result.models)
      setTestState({ status: 'idle' })
    }
    setListState({ status: 'done', result })
  }

  async function handleTest() {
    const target = defaultModel || models[0]
    if (!target) {
      setTestState({ status: 'done', result: { ok: false, latencyMs: 0, message: '请先添加至少一个模型' } })
      return
    }

    setTestState({ status: 'testing' })
    const result = await runTest({
      id: initial?.id,
      providerId,
      model: target,
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.length > 0 ? apiKey : undefined
    })
    setTestState({ status: 'done', result })
  }

  async function handleSubmit() {
    setSubmitting(true)
    setError(null)

    const input: SaveModelConfigInput = {
      id: initial?.id,
      providerId,
      label: label.trim(),
      models,
      model: defaultModel || models[0],
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.length > 0 ? apiKey : undefined,
      contextWindow: contextWindowValue
    }

    try {
      await save(input)
      onDone()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="供应商">
          <select
            value={providerId}
            onChange={(event) => handleProviderChange(event.target.value as ProviderId)}
            className={inputClass}
          >
            {presets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="显示名称">
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="例如：本地 Qwen"
            className={inputClass}
          />
        </Field>

        <div className="col-span-2">
          <Field label="接口地址">
            <input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder={preset.defaultBaseUrl}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="col-span-2">
          <Field label={preset.requiresApiKey ? 'API Key' : 'API Key（可选）'}>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                initial?.apiKeyUnreadable
                  ? '原密钥已失效，请重新填写'
                  : initial?.hasApiKey
                    ? '留空表示沿用已保存的密钥'
                    : '粘贴密钥'
              }
              className={inputClass}
            />
          </Field>
        </div>
        <div className="col-span-2">
          <Field label="上下文窗口（tokens）">
            <input
              type="number"
              value={contextWindow}
              onChange={(event) => setContextWindow(event.target.value)}
              placeholder={`留空使用默认值（${formatTokens(inferredWindow)}）`}
              title={`默认值：${exactTokens(inferredWindow)} tokens`}
              className={inputClass}
            />
          </Field>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-body-sm text-fg-muted">
            模型清单（{models.length}）· 点击设为默认
          </span>
          <button
            type="button"
            onClick={() => void handleFetchModels()}
            disabled={listState.status === 'loading' || baseUrl.trim().length === 0}
            title="按当前接口地址拉取可用模型"
            className="flex items-center gap-1 text-meta text-fg-muted transition-colors hover:text-fg disabled:opacity-50"
          >
            {listState.status === 'loading' ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <ListPlus size={11} />
            )}
            {listState.status === 'loading' ? '获取中…' : '自动获取'}
          </button>
        </div>

        {models.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-2 py-3 text-center text-meta text-fg-muted">
            还没有模型，可以「自动获取」或手动添加
          </p>
        ) : (
          <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
            {models.map((name) => (
              <span
                key={name}
                className={cn(
                  'flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-meta',
                  name === defaultModel
                    ? 'border-primary bg-primary/10 text-fg'
                    : 'border-border text-fg-muted'
                )}
              >
                <button
                  type="button"
                  onClick={() => setDefaultModel(name)}
                  title={name === defaultModel ? '当前默认模型' : '设为默认模型'}
                  className="flex items-center gap-1"
                >
                  {name === defaultModel && <Star size={9} className="shrink-0" />}
                  {name}
                </button>
                <button
                  type="button"
                  aria-label={`移除 ${name}`}
                  title="移除"
                  onClick={() => removeModel(name)}
                  className="text-fg-muted/70 transition-colors hover:text-red-400"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex gap-2">
          <input
            value={draftModel}
            onChange={(event) => setDraftModel(event.target.value)}
            onKeyDown={handleAddKeyDown}
            placeholder="手动添加模型标识，回车确认"
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => addModel(draftModel)}
            disabled={draftModel.trim().length === 0}
            className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-50"
          >
            <Plus size={12} />
            添加
          </button>
        </div>

        {listState.status === 'done' && !listState.result.ok && (
          <p className="mt-2 flex items-start gap-1.5 rounded-md bg-red-500/10 px-2 py-1.5 text-body-sm text-red-400">
            <X size={13} className="mt-0.5 shrink-0" />
            <span className="break-all">{listState.result.message ?? '获取模型列表失败'}</span>
          </p>
        )}
      </div>

      {testState.status === 'done' && <TestResultLine result={testState.result} />}
      {error && <p className="mt-3 text-body-sm text-red-400">{error}</p>}

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testState.status === 'testing' || models.length === 0}
          className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-50"
        >
          {testState.status === 'testing' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <PlugZap size={13} />
          )}
          {testState.status === 'testing' ? '测试中…' : '测试连接'}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDone}
            className="rounded-md px-2.5 py-1.5 text-body-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit || submitting}
            className="rounded-md bg-primary px-3 py-1.5 text-body-sm font-medium text-primary-fg transition-opacity disabled:opacity-50"
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}

const inputClass =
  'w-full rounded-md border border-border bg-overlay px-2 py-1.5 text-body-sm outline-none transition-colors focus:border-primary'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-body-sm text-fg-muted">{label}</span>
      {children}
    </label>
  )
}

/** 连通性测试结果的一行展示 */
function TestResultLine({ result }: { result: TestResult }) {
  return (
    <div
      className={cn(
        'mt-3 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-body-sm',
        result.ok ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
      )}
    >
      {result.ok ? (
        <Check size={13} className="mt-0.5 shrink-0" />
      ) : (
        <X size={13} className="mt-0.5 shrink-0" />
      )}
      <span className="break-all">
        {result.ok
          ? `连接成功，耗时 ${result.latencyMs} ms${result.sample ? `，返回：${result.sample}` : ''}`
          : `连接失败：${result.message ?? '未知原因'}`}
      </span>
    </div>
  )
}

function presetOf(presets: ProviderPreset[], id: ProviderId): ProviderPreset {
  const preset = presets.find((item) => item.id === id)
  if (!preset) throw new Error(`未知的供应商：${id}`)
  return preset
}

import { randomUUID } from 'node:crypto'
import {
  defaultPermissionSetting,
  permissionSettingSchema
} from '@mini-coding/shared'
import type {
  GrantScope,
  PermissionDecision,
  PermissionMode,
  PermissionRequest,
  PermissionSetting,
  ToolRisk
} from '@mini-coding/shared'
import type { PermissionOutcome } from '@mini-coding/agent-core'
import type { EditPreviewPlan } from './editPreviewService'
import { readPreference, removePreference, writePreference } from '../storage/preferencesRepository'
import { findSession, setSessionPermissionMode } from '../storage/sessionRepository'

/** 计划模式的流程约束：宿主会把它接在系统提示后面 */
export const PLAN_MODE_NOTE = [
  '当前是计划模式：只读，不能修改文件或执行命令。请按以下顺序推进：',
  '1. 先用读取与检索工具了解项目现状。',
  '2. 如果提供了联网检索能力，先查一下同类项目通常怎么做（架构、目录组织、常见取舍）。',
  '3. 调用 propose_plans 给出 2~4 个候选方案，每个写清怎么做与代价，让用户点选。',
  '   多个方案时必须给出推荐的一条（recommendedIndex）并用一句话说明理由（recommendReason）；方案名不超过 20 字，说明不超过 60 字。',
  '4. 用户选定后，再输出详细方案（改哪些文件、分几步、风险与回退），不要直接动手。',
  '若本次没有联网能力，在方案里如实注明「未联网调研」，不要编造参考来源。'
].join('\n')

interface PendingPermission {
  runId: string
  sessionId: string
  toolName: string
  risk: ToolRisk
  /** 用户只接受其中几块时由它落盘 */
  applyPartial?: (accepted: number[]) => Promise<string>
  resolve: (outcome: PermissionOutcome) => void
}

const pending = new Map<string, PendingPermission>()

/** 用户选择「本次会话都允许」的内容，按会话记录；内容与偏好里的备份保持一致 */
const sessionGrants = new Map<string, Set<string>>()

/** 授权键：按会话存放，重启后依然有效 */
function grantsKey(sessionId: string): string {
  return `permission.grants.${sessionId}`
}

/** 授权条目：`tool:<工具名>` 表示整个工具，`tool:<工具名>:<范围>` 表示只放开这个范围 */
function grantKey(toolName: string, scopeKey?: string | null): string {
  return scopeKey ? `tool:${toolName}:${scopeKey}` : `tool:${toolName}`
}

/** 早期版本存的是裸工具名，读出来时统一成新格式 */
function normalizeGrant(entry: string): string {
  return entry.includes(':') ? entry : `tool:${entry}`
}

/**
 * 判断这次调用是否已被授权。
 * 目录范围覆盖其下层，因此放开 `src` 之后 `src/deep/x.ts` 也在范围内。
 */
function isGranted(grants: Set<string>, toolName: string, scope: GrantScope | null): boolean {
  if (grants.has(grantKey(toolName))) return true
  if (!scope) return false

  const prefix = `tool:${toolName}:`

  for (const entry of grants) {
    if (!entry.startsWith(prefix)) continue

    const stored = entry.slice(prefix.length)
    if (stored === scope.key) return true

    if (stored.startsWith('dir:') && scope.key.startsWith('dir:')) {
      const base = stored.slice('dir:'.length)
      const current = scope.key.slice('dir:'.length)
      if (current.startsWith(`${base}/`)) return true
    }
  }

  return false
}

/**
 * 取某个会话的授权集合。
 * 内存里没有时从偏好读一次，避免每次确认都查库。
 */
function loadGrants(sessionId: string): Set<string> {
  const cached = sessionGrants.get(sessionId)
  if (cached) return cached

  const stored = readPreference<string[]>(grantsKey(sessionId))
  const grants = new Set((Array.isArray(stored) ? stored : []).map(normalizeGrant))
  sessionGrants.set(sessionId, grants)
  return grants
}

function saveGrants(sessionId: string, grants: Set<string>): void {
  writePreference(grantsKey(sessionId), [...grants])
}

/** 会话被删除时清掉它的授权 */
export function clearPermissionGrants(sessionId: string): void {
  sessionGrants.delete(sessionId)
  removePreference(grantsKey(sessionId))
}

const PERMISSION_SETTINGS_KEY = 'permission.settings'

/** 新会话使用的默认权限模式 */
export function getPermissionSetting(): PermissionSetting {
  const parsed = permissionSettingSchema.safeParse(readPreference<unknown>(PERMISSION_SETTINGS_KEY))
  return parsed.success ? parsed.data : defaultPermissionSetting()
}

export function savePermissionSetting(input: PermissionSetting): PermissionSetting {
  const setting = permissionSettingSchema.parse(input)
  writePreference(PERMISSION_SETTINGS_KEY, setting)
  return setting
}

/**
 * 会话当前权限模式。
 * 运行时为准（生成中切换立即生效），落库只为重启后恢复；
 * 老会话没有存过值，按通用里的默认值算。
 */
const sessionModes = new Map<string, PermissionMode>()

export function getSessionMode(sessionId: string): PermissionMode {
  const cached = sessionModes.get(sessionId)
  if (cached) return cached

  const mode = findSession(sessionId)?.permissionMode ?? getPermissionSetting().defaultMode
  sessionModes.set(sessionId, mode)
  return mode
}

/** 会话被删除时清掉它的运行时模式 */
export function clearSessionMode(sessionId: string): void {
  sessionModes.delete(sessionId)
}

/** 这个模式下，这一类工具不必询问就能直接执行 */
function modeAllows(mode: PermissionMode, risk: ToolRisk): boolean {
  if (mode === 'full') return true
  if (mode === 'auto-edit') return risk === 'write'
  // 读类工具本来就不进闸门；计划模式剩下的写/执行一律不放行
  return false
}

/**
 * 切换会话的权限模式：立即生效 + 落库，
 * 并把该会话里「新权限本来就允许」的待确认请求就地放行（不完全靠用户手动点）。
 * 返回被自动放行的 requestId，界面据此把确认框收掉。
 */
export function setSessionMode(sessionId: string, mode: PermissionMode): string[] {
  sessionModes.set(sessionId, mode)
  setSessionPermissionMode({ id: sessionId, mode })

  const released: string[] = []

  for (const [requestId, entry] of pending) {
    if (entry.sessionId !== sessionId) continue
    if (!modeAllows(mode, entry.risk)) continue

    pending.delete(requestId)
    entry.resolve({ allowed: true })
    released.push(requestId)
  }

  return released
}

export interface PermissionGate {
  /**
   * preview 为空表示这次不给逐块选择，只做放行 / 拒绝；
   * grant 为空表示这次只能按整个工具放开。
   */
  request: (
    request: Omit<PermissionRequest, 'requestId' | 'runId' | 'grant'>,
    options?: { preview?: EditPreviewPlan | null; grant?: GrantScope | null }
  ) => Promise<PermissionOutcome>
}

/**
 * 为一次运行创建确认闸门。
 * 读类工具不经过这里；写与执行类工具会阻塞，直到用户在界面上做出选择。
 */
export function createPermissionGate(
  runId: string,
  notify: (request: PermissionRequest) => void
): PermissionGate {
  return {
    async request(input, options = {}) {
      if (isGranted(loadGrants(input.sessionId), input.call.name, options.grant ?? null)) {
        return { allowed: true }
      }

      // 会话权限模式：每次请求都重新读，生成过程中切换立即生效
      const mode = getSessionMode(input.sessionId)

      if (modeAllows(mode, input.risk)) {
        return { allowed: true }
      }

      if (mode === 'plan') {
        return { allowed: false, note: PLAN_MODE_NOTE }
      }

      const requestId = randomUUID()

      return new Promise<PermissionOutcome>((resolve) => {
        pending.set(requestId, {
          runId,
          sessionId: input.sessionId,
          toolName: input.call.name,
          risk: input.risk,
          applyPartial: options.preview?.applyPartial,
          resolve
        })

        notify({
          ...input,
          preview: options.preview?.preview ?? null,
          grant: options.grant ?? null,
          requestId,
          runId
        })
      })
    }
  }
}

/** 处理渲染进程回传的确认结果 */
export async function resolvePermission(input: {
  requestId: string
  decision: PermissionDecision
  acceptedHunks?: number[]
  scopeKey?: string
}): Promise<void> {
  const entry = pending.get(input.requestId)
  if (!entry) return

  pending.delete(input.requestId)

  if (input.decision === 'deny') {
    entry.resolve({ allowed: false })
    return
  }

  if (input.decision === 'allow-hunks' && entry.applyPartial) {
    // 部分接受：工具本身不再执行，由宿主按选择落盘。
    // 这是对「这次内容」的一次性决定，因此不记任何授权。
    try {
      entry.resolve({ allowed: false, note: await entry.applyPartial(input.acceptedHunks ?? []) })
    } catch (error) {
      entry.resolve({
        allowed: false,
        note: `按选择写入失败：${error instanceof Error ? error.message : String(error)}`
      })
    }
    return
  }

  if (input.decision === 'allow-session') {
    const grants = loadGrants(entry.sessionId)
    grants.add(grantKey(entry.toolName, input.scopeKey))
    saveGrants(entry.sessionId, grants)
  }

  entry.resolve({ allowed: true })
}

/** 运行被中断时，让所有等待确认的调用立即按拒绝处理 */
export function cancelPermissionsForRun(runId: string): void {
  for (const [requestId, entry] of pending) {
    if (entry.runId !== runId) continue
    pending.delete(requestId)
    entry.resolve({ allowed: false })
  }
}

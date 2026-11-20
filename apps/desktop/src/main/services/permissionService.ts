import { randomUUID } from 'node:crypto'
import type { GrantScope, PermissionDecision, PermissionRequest } from '@mini-coding/shared'
import type { PermissionOutcome } from '@mini-coding/agent-core'
import type { EditPreviewPlan } from './editPreviewService'
import { readPreference, removePreference, writePreference } from '../storage/preferencesRepository'

interface PendingPermission {
  runId: string
  sessionId: string
  toolName: string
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

      const requestId = randomUUID()

      return new Promise<PermissionOutcome>((resolve) => {
        pending.set(requestId, {
          runId,
          sessionId: input.sessionId,
          toolName: input.call.name,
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

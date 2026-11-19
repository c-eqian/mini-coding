import { randomUUID } from 'node:crypto'
import type { PermissionDecision, PermissionRequest } from '@mini-coding/shared'
import { readPreference, removePreference, writePreference } from '../storage/preferencesRepository'

interface PendingPermission {
  runId: string
  sessionId: string
  toolName: string
  resolve: (allowed: boolean) => void
}

const pending = new Map<string, PendingPermission>()

/** 用户选择「本次会话都允许」的工具，按会话记录；内容与偏好里的备份保持一致 */
const sessionGrants = new Map<string, Set<string>>()

/** 授权键：按会话存放，重启后依然有效 */
function grantsKey(sessionId: string): string {
  return `permission.grants.${sessionId}`
}

/**
 * 取某个会话的授权集合。
 * 内存里没有时从偏好读一次，避免每次确认都查库。
 */
function loadGrants(sessionId: string): Set<string> {
  const cached = sessionGrants.get(sessionId)
  if (cached) return cached

  const stored = readPreference<string[]>(grantsKey(sessionId))
  const grants = new Set(Array.isArray(stored) ? stored : [])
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
  request: (request: Omit<PermissionRequest, 'requestId' | 'runId'>) => Promise<boolean>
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
    async request(input) {
      if (loadGrants(input.sessionId).has(input.call.name)) return true

      const requestId = randomUUID()

      return new Promise<boolean>((resolve) => {
        pending.set(requestId, {
          runId,
          sessionId: input.sessionId,
          toolName: input.call.name,
          resolve
        })

        notify({ ...input, requestId, runId })
      })
    }
  }
}

/** 处理渲染进程回传的确认结果 */
export function resolvePermission(requestId: string, decision: PermissionDecision): void {
  const entry = pending.get(requestId)
  if (!entry) return

  pending.delete(requestId)

  if (decision === 'allow-session') {
    const grants = loadGrants(entry.sessionId)
    grants.add(entry.toolName)
    saveGrants(entry.sessionId, grants)
  }

  entry.resolve(decision !== 'deny')
}

/** 运行被中断时，让所有等待确认的调用立即按拒绝处理 */
export function cancelPermissionsForRun(runId: string): void {
  for (const [requestId, entry] of pending) {
    if (entry.runId !== runId) continue
    pending.delete(requestId)
    entry.resolve(false)
  }
}

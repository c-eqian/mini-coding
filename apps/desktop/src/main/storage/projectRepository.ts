import { randomUUID } from 'node:crypto'
import type { CreateProjectInput, Project } from '@mini-coding/shared'
import { getDatabase } from './database'

interface ProjectRow {
  id: string
  name: string
  path: string
  created_at: number
  updated_at: number
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

/** 按最近使用时间列出全部项目 */
export function listProjects(): Project[] {
  const rows = getDatabase()
    .prepare('SELECT * FROM projects ORDER BY updated_at DESC, rowid DESC')
    .all() as ProjectRow[]

  return rows.map(toProject)
}

export function findProject(id: string): Project | null {
  const row = getDatabase().prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | undefined

  return row ? toProject(row) : null
}

/** 按目录查项目，用于避免同一个目录被重复添加 */
export function findProjectByPath(path: string): Project | null {
  const row = getDatabase().prepare('SELECT * FROM projects WHERE path = ?').get(path) as
    | ProjectRow
    | undefined

  return row ? toProject(row) : null
}

export function createProject(input: CreateProjectInput): Project {
  const now = Date.now()
  const project: Project = {
    id: randomUUID(),
    name: input.name,
    path: input.path,
    createdAt: now,
    updatedAt: now
  }

  getDatabase()
    .prepare(
      'INSERT INTO projects (id, name, path, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(project.id, project.name, project.path, project.createdAt, project.updatedAt)

  return project
}

/** 删除项目，其下会话与消息由外键级联清理 */
export function removeProject(id: string): void {
  getDatabase().prepare('DELETE FROM projects WHERE id = ?').run(id)
}

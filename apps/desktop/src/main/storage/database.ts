import { join } from 'node:path'
import { app } from 'electron'
import Database from 'better-sqlite3'
import { runMigrations } from './migrations'

/** better-sqlite3 的连接实例类型 */
export type AppDatabase = InstanceType<typeof Database>

let connection: AppDatabase | null = null

/** 打开（或复用）应用数据库，首次打开时执行建表迁移 */
export function getDatabase(): AppDatabase {
  if (connection) return connection

  const file = join(app.getPath('userData'), 'mini-coding.db')
  const database = new Database(file)

  // WAL 提升读写并发；开启外键约束以支持级联删除
  database.pragma('journal_mode = WAL')
  database.pragma('foreign_keys = ON')

  runMigrations(database)
  connection = database
  return database
}

/** 退出前释放连接，确保 WAL 落盘 */
export function closeDatabase(): void {
  connection?.close()
  connection = null
}

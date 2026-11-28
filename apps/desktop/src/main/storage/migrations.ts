import type { AppDatabase } from './database'

interface Migration {
  version: number
  statements: string[]
}

/**
 * 按版本号顺序维护的建表语句。
 * 通过 SQLite 内置的 user_version 记录当前版本，避免额外维护版本表。
 */
const migrations: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE projects (
         id         TEXT PRIMARY KEY,
         name       TEXT NOT NULL,
         path       TEXT NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,

      `CREATE TABLE model_configs (
         id          TEXT PRIMARY KEY,
         provider_id TEXT NOT NULL,
         label       TEXT NOT NULL,
         model       TEXT NOT NULL,
         base_url    TEXT NOT NULL,
         api_key     TEXT NOT NULL,
         created_at  INTEGER NOT NULL,
         updated_at  INTEGER NOT NULL
       )`,

      `CREATE TABLE sessions (
         id              TEXT PRIMARY KEY,
         project_id      TEXT REFERENCES projects(id) ON DELETE CASCADE,
         title           TEXT NOT NULL,
         model_config_id TEXT REFERENCES model_configs(id) ON DELETE SET NULL,
         created_at      INTEGER NOT NULL,
         updated_at      INTEGER NOT NULL
       )`,
      `CREATE INDEX idx_sessions_project ON sessions(project_id)`,

      `CREATE TABLE messages (
         id           TEXT PRIMARY KEY,
         session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
         role         TEXT NOT NULL,
         content      TEXT NOT NULL,
         reasoning    TEXT,
         tool_calls   TEXT,
         tool_call_id TEXT,
         usage        TEXT,
         created_at   INTEGER NOT NULL
       )`,
      `CREATE INDEX idx_messages_session ON messages(session_id, created_at)`
    ]
  },
  {
    // 工具消息需要保留执行结果状态，重开应用后卡片才知道该显示成功还是失败
    version: 2,
    statements: [`ALTER TABLE messages ADD COLUMN tool_status TEXT`]
  },
  {
    // 一个供应商连接下可以挂多个模型，会话也要记住当前用的是哪一个
    version: 3,
    statements: [
      `ALTER TABLE model_configs ADD COLUMN models TEXT`,
      // 老数据里一条配置只有一个模型，直接转成单元素列表
      `UPDATE model_configs SET models = json_array(model) WHERE models IS NULL`,
      `ALTER TABLE sessions ADD COLUMN model TEXT`
    ]
  },
  {
    // 界面偏好用一张键值表承载，避免每加一项设置就动表结构；
    // 导入的主题单独建表，内置主题仍随应用分发、不入库
    version: 4,
    statements: [
      `CREATE TABLE preferences (
         key   TEXT PRIMARY KEY,
         value TEXT NOT NULL
       )`,

      `CREATE TABLE themes (
         id         TEXT PRIMARY KEY,
         name       TEXT NOT NULL,
         author     TEXT NOT NULL,
         version    TEXT NOT NULL,
         appearance TEXT NOT NULL,
         tokens     TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`
    ]
  },
  {
    // 回退用会话上的一个指针表示：它之后的消息视为隐藏，取消回退即可恢复；
    // 压缩摘要按会话存一条，只影响发给模型的内容，不改动消息表
    version: 5,
    statements: [
      `ALTER TABLE sessions ADD COLUMN rewound_at_message_id TEXT`,

      `CREATE TABLE compactions (
         session_id         TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
         through_message_id TEXT NOT NULL,
         summary            TEXT NOT NULL,
         compressed_count   INTEGER NOT NULL,
         model              TEXT,
         created_at         INTEGER NOT NULL,
         updated_at         INTEGER NOT NULL
       )`
    ]
  },
  {
    // 上下文窗口大小，用于算上下文占用；为空表示按模型名推断
    version: 6,
    statements: [`ALTER TABLE model_configs ADD COLUMN context_window INTEGER`]
  },
  {
    // 每个会话记住自己的权限模式；老会话留空，读的时候按通用里的默认值补
    version: 7,
    statements: [`ALTER TABLE sessions ADD COLUMN permission_mode TEXT`]
  },
  {
    // 计划模式下产出的消息在界面上用小字方案卡呈现，需要记住它是在哪种模式下产出的
    version: 8,
    statements: [`ALTER TABLE messages ADD COLUMN plan_mode INTEGER`]
  }
]

/** 将数据库升级到最新版本，已是最新版时不做任何事 */
export function runMigrations(database: AppDatabase): void {
  const currentVersion = database.pragma('user_version', { simple: true }) as number

  for (const migration of migrations) {
    if (migration.version <= currentVersion) continue

    // 单个版本的迁移整体成功或整体回滚
    database.transaction(() => {
      for (const statement of migration.statements) {
        database.exec(statement)
      }
      database.pragma(`user_version = ${migration.version}`)
    })()
  }
}

import { defineConfig } from 'bumpp'

/**
 * 发版配置。
 * 只改真正参与打包的 apps/desktop/package.json——packages/* 是内部源码包，
 * 不参与产物命名，跟着应用走只会制造噪音。
 */
export default defineConfig({
  files: ['apps/desktop/package.json', 'package.json'],
  // 顺序即执行序：先检查、再生成 CHANGELOG，全部通过才 commit。
  // bump 已完成，所以 CHANGELOG 段落里读到的是新版本号。
  execute: 'pnpm typecheck && pnpm lint && pnpm changelog',
  commit: 'chore(release): v{version}',
  tag: 'v{version}',
  push: true
})

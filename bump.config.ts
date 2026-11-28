import { defineConfig } from 'bumpp'

/**
 * 发版配置。
 * 只改真正参与打包的 apps/desktop/package.json——packages/* 是内部源码包，
 * 不参与产物命名，跟着应用走只会制造噪音。
 */
export default defineConfig({
  files: ['apps/desktop/package.json', 'package.json'],
  /**
   * 走 npm 脚本而不是直接写 'a && b && c'：
   * bumpp 在自己的进程里执行这条命令，Windows 上不经过 shell，
   * && 会被当成 tsc 的参数传进去。交给 pnpm 解释才跨平台一致。
   */
  execute: 'pnpm release:prepare',
  commit: 'chore(release): v{version}',
  tag: 'v{version}',
  push: true,
  /**
   * execute 生成的 CHANGELOG.md 不在 bumpp 自己改的文件列表里，
   * 只靠它默认的 git add 会漏掉，提交里就只剩两个 package.json。
   * git commit --all 让这次提交带上工作区里全部改动（发版前工作区必须是干净的）。
   */
  all: true
})

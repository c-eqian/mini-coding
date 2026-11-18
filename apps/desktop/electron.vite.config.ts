import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// 工作区内的包以 TypeScript 源码形式直接参与打包，因此需要排除外部化处理
const workspacePackages = ['@mini-coding/shared', '@mini-coding/llm', '@mini-coding/agent-core']

/**
 * 生产环境的内容安全策略。
 * 打包后渲染进程走 file:// 加载，webRequest.onHeadersReceived 不会拦到这类请求，
 * 因此策略只能通过 head 里的 meta 标签下发，这里在构建时注入。
 * frame-src 只放开预览协议（mc-preview），页面内容由它自己的响应头约束。
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src mc-preview:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

/** 只在构建产物里注入 CSP，开发模式仍需要 Vite 的 HMR 与内联脚本 */
function productionCspPlugin(): Plugin {
  return {
    name: 'mini-coding:production-csp',
    apply: 'build',
    transformIndexHtml(html: string) {
      return html.replace(
        '</head>',
        `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />\n  </head>`
      )
    }
  }
}

/** 工作区包的路径别名，主进程 / 预加载 / 渲染进程共用 */
function workspaceAliases(): Record<string, string> {
  return {
    '@mini-coding/shared': resolve('../../packages/shared/src'),
    '@mini-coding/llm': resolve('../../packages/llm/src'),
    '@mini-coding/agent-core': resolve('../../packages/agent-core/src')
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: workspacePackages })],
    resolve: { alias: workspaceAliases() },
    build: {
      rollupOptions: {
        // pluginHost 是插件宿主，作为独立入口打进 out/main，由 utilityProcess 启动
        input: {
          index: resolve('src/main/index.ts'),
          pluginHost: resolve('src/main/pluginHost.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: workspacePackages })],
    resolve: { alias: workspaceAliases() }
  },
  renderer: {
    resolve: {
      alias: {
        ...workspaceAliases(),
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), productionCspPlugin()],
    build: {
      rollupOptions: {
        // quick 是快捷弹窗的迷你页面，与主界面共用同一套样式与预加载脚本
        input: {
          index: resolve('src/renderer/index.html'),
          quick: resolve('src/renderer/quick.html')
        }
      }
    }
  }
})

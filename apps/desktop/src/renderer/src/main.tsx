import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ThemeBackground } from './features/themes/ThemeBackground'
import './styles/globals.css'
// 代码高亮主题与 globals.css 里的代码块底色保持一致
import 'highlight.js/styles/github-dark.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('找不到 #root 挂载点')
}

createRoot(container).render(
  <React.StrictMode>
    {/* 背景必须画在应用容器之外，否则会被面板自身的底色盖住 */}
    <ThemeBackground />
    <App />
  </React.StrictMode>
)

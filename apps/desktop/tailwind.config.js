/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 面板类颜色额外乘上 --surface-alpha：启用背景图时调低它，面板就变成半透明
        surface: 'hsl(var(--color-surface) / calc(var(--surface-alpha, 1) * <alpha-value>))',
        'surface-raised':
          'hsl(var(--color-surface-raised) / calc(var(--surface-alpha, 1) * <alpha-value>))',
        'surface-hover':
          'hsl(var(--color-surface-hover) / calc(var(--surface-alpha, 1) * <alpha-value>))',
        border: 'hsl(var(--color-border) / calc(var(--surface-alpha, 1) * <alpha-value>))',
        // 浮层用色不乘 --surface-alpha：弹窗、下拉、输入框和代码块始终保持不透明
        overlay: 'hsl(var(--color-overlay) / <alpha-value>)',
        fg: 'hsl(var(--color-fg) / <alpha-value>)',
        'fg-muted': 'hsl(var(--color-fg-muted) / <alpha-value>)',
        primary: 'hsl(var(--color-primary) / <alpha-value>)',
        'primary-fg': 'hsl(var(--color-primary-fg) / <alpha-value>)'
      },
      borderRadius: {
        card: '12px'
      },
      // 界面字号走 CSS 变量，与 rem 间距解耦；改档位只影响文字
      fontSize: {
        meta: 'var(--font-meta)',
        'body-sm': 'var(--font-body-sm)',
        body: 'var(--font-body)',
        title: 'var(--font-title)'
      },
      /*
       * 等宽字体保留等宽拉丁字形，但把中文回退换成黑体。
       * 默认栈在 Windows 上会让代码里的中文落到宋体（NSimSun），和正文的黑体割裂。
       */
      fontFamily: {
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          "'Liberation Mono'",
          "'Courier New'",
          "'Microsoft YaHei'",
          "'PingFang SC'",
          'monospace'
        ]
      }
    }
  },
  plugins: []
}

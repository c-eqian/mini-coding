const js = require('@eslint/js')
const tseslint = require('typescript-eslint')
const reactHooks = require('eslint-plugin-react-hooks')
const prettier = require('eslint-config-prettier')
const globals = require('globals')

/** 仅对源码生效的配置块，需要把 files 作用域补上，避免误伤配置文件 */
const scopeTo = (configs, files) => configs.map((config) => ({ ...config, files }))

const sourceFiles = ['**/*.{ts,tsx}']
const configFiles = ['**/*.js', '**/*.cjs']

module.exports = tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/out/**', '**/release/**'] },

  // 应用源码：TypeScript + React
  ...scopeTo([js.configs.recommended, ...tseslint.configs.recommended], sourceFiles),
  {
    files: sourceFiles,
    languageOptions: {
      globals: { ...globals.node, ...globals.browser }
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }]
    }
  },

  // 构建与配置文件：CommonJS
  ...scopeTo([js.configs.recommended], configFiles),
  {
    files: configFiles,
    languageOptions: { globals: { ...globals.node } }
  },

  prettier
)

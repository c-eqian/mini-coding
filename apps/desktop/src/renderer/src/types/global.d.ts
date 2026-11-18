import type { MiniCodingApi } from '../../../preload'

declare global {
  interface Window {
    /** 由 preload 注入的受控 API */
    api: MiniCodingApi
  }
}

export {}

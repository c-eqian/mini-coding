import type { ProviderId, ProviderPreset } from '@mini-coding/shared'
import type { Provider, ProviderConfig } from './types'
import { createAnthropicProvider } from './providers/anthropic'
import { createGeminiProvider } from './providers/gemini'
import { createOllamaProvider } from './providers/ollama'
import { createOpenAiProvider } from './providers/openai'

interface ProviderDefinition {
  preset: ProviderPreset
  create: (config: ProviderConfig) => Provider
}

/**
 * 供应商的预置信息与适配器工厂。
 * 这里同时是设置页表单默认值、以及主进程发起请求的唯一来源，避免两处各写一份导致漂移。
 */
const definitions: Record<ProviderId, ProviderDefinition> = {
  openai: {
    preset: {
      id: 'openai',
      label: 'OpenAI 兼容',
      defaultBaseUrl: 'https://api.openai.com/v1',
      requiresApiKey: true
    },
    create: createOpenAiProvider
  },
  anthropic: {
    preset: {
      id: 'anthropic',
      label: 'Anthropic',
      defaultBaseUrl: 'https://api.anthropic.com',
      requiresApiKey: true
    },
    create: createAnthropicProvider
  },
  gemini: {
    preset: {
      id: 'gemini',
      label: 'Google Gemini',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com',
      requiresApiKey: true
    },
    create: createGeminiProvider
  },
  ollama: {
    preset: {
      id: 'ollama',
      label: 'Ollama（本地）',
      defaultBaseUrl: 'http://localhost:11434',
      requiresApiKey: false
    },
    create: createOllamaProvider
  }
}

export function listProviderPresets(): ProviderPreset[] {
  return Object.values(definitions).map((definition) => definition.preset)
}

export function createProvider(config: ProviderConfig): Provider {
  return definitions[config.providerId].create(config)
}

import { safeStorage } from 'electron'

/**
 * 敏感信息（当前用于模型 API Key）的落库加解密。
 * 加密不可用时原样保存，保证功能可用；带 `enc:` 前缀的才是密文。
 */
const CIPHER_PREFIX = 'enc:'

export function encryptSecret(plainText: string): string {
  if (!plainText || !safeStorage.isEncryptionAvailable()) return plainText
  return `${CIPHER_PREFIX}${safeStorage.encryptString(plainText).toString('base64')}`
}

export function decryptSecret(stored: string): string {
  if (!stored.startsWith(CIPHER_PREFIX)) return stored

  try {
    return safeStorage.decryptString(Buffer.from(stored.slice(CIPHER_PREFIX.length), 'base64'))
  } catch {
    // 密钥环境变化（例如换机器）会导致解密失败，此时按未配置处理
    return ''
  }
}

/**
 * 判断一条密文是不是解不开。
 * 用来把「没配过密钥」和「配过但解不开」区分开——后者要让用户知道该重新填一次。
 */
export function isSecretUnreadable(stored: string): boolean {
  if (!stored.startsWith(CIPHER_PREFIX)) return false

  try {
    safeStorage.decryptString(Buffer.from(stored.slice(CIPHER_PREFIX.length), 'base64'))
    return false
  } catch {
    return true
  }
}

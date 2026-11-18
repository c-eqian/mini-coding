import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { inflateRawSync } from 'node:zlib'

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50

/** 从尾部往前找中央目录结束标记；注释最长 65535 字节 */
function findEndOfCentralDirectory(buffer: Buffer): number {
  const stop = Math.max(0, buffer.length - 0xffff - 22)

  for (let offset = buffer.length - 22; offset >= stop; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset
  }

  return -1
}

/**
 * 解出压缩包里的全部文件。
 * 只支持 stored（0）与 deflate（8）两种方式，zip64 明确报错而不是猜。
 * 每个目标路径都会做越界校验，不允许 ../ 逃出目标目录。
 */
export async function extractZip(buffer: Buffer, targetDir: string): Promise<string[]> {
  const eocd = findEndOfCentralDirectory(buffer)
  if (eocd < 0) throw new Error('不是有效的 zip 文件')

  const total = buffer.readUInt16LE(eocd + 10)
  const directoryOffset = buffer.readUInt32LE(eocd + 16)
  if (total === 0xffff || directoryOffset === 0xffffffff) {
    throw new Error('暂不支持 zip64 压缩包')
  }

  const written: string[] = []
  let cursor = directoryOffset

  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw new Error('压缩包目录已损坏')
    }

    const method = buffer.readUInt16LE(cursor + 10)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString('utf8')
      .replace(/\\/g, '/')

    cursor += 46 + nameLength + extraLength + commentLength

    // 目录条目本身不落盘，靠文件条目自动建目录
    if (!name || name.endsWith('/')) continue

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new Error(`压缩包条目损坏：${name}`)
    }

    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const raw = buffer.subarray(dataStart, dataStart + compressedSize)

    const content =
      method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null
    if (!content) throw new Error(`不支持的压缩方式（${method}）：${name}`)

    const target = join(targetDir, name)
    const rest = relative(targetDir, target)
    if (rest.startsWith('..') || isAbsolute(rest)) {
      throw new Error(`压缩包里有越界路径：${name}`)
    }

    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content)
    written.push(name)
  }

  return written
}

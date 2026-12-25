/**
 * A small ZIP writer and reader for backups. Files are stored uncompressed (video does not
 * shrink), and ZIP64 is used when needed, so backups can be larger than 4 GB. The result is
 * a Blob that points at its source Blobs, so videos are never all held in memory.
 */
import { FriendlyError } from './errors'

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

export function crc32(bytes: Uint8Array, previous = 0): number {
  let crc = ~previous
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return ~crc >>> 0
}

const READ_SIZE = 4 * 1024 * 1024
const MAX32 = 0xffffffff
const MAX16 = 0xffff

type Field = [size: 2 | 4 | 8, value: number]
function pack(fields: Field[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(fields.reduce((n, [size]) => n + size, 0))
  const view = new DataView(bytes.buffer)
  let at = 0
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else if (size === 4) view.setUint32(at, value, true)
    else view.setBigUint64(at, BigInt(value), true)
    at += size
  }
  return bytes
}

export interface ZipInput {
  name: string
  blob: Blob
}

interface BuildOptions {
  onProgress?: (bytes: number) => void
  signal?: AbortSignal
  /** Sizes from here up use ZIP64. Only tests change this. */
  zip64From?: number
}

export async function buildZip(inputs: ZipInput[], { onProgress, signal, zip64From = MAX32 }: BuildOptions = {}): Promise<Blob> {
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: BlobPart[] = []
  const directory: BlobPart[] = []
  let offset = 0
  let directorySize = 0
  let done = 0

  for (const { name, blob } of inputs) {
    let crc = 0
    for (let at = 0; at < blob.size; at += READ_SIZE) {
      signal?.throwIfAborted()
      const bytes = new Uint8Array(await blob.slice(at, at + READ_SIZE).arrayBuffer())
      crc = crc32(bytes, crc)
      onProgress?.((done += bytes.length))
    }
    const nameBytes = new TextEncoder().encode(name)
    const big = blob.size >= zip64From
    const far = offset >= zip64From
    const size32 = big ? MAX32 : blob.size
    const version = big || far ? 45 : 20
    const shared: Field[] = [[2, 0x0800], [2, 0], [2, time], [2, date], [4, crc], [4, size32], [4, size32], [2, nameBytes.length]]

    const localExtra = big ? pack([[2, 1], [2, 16], [8, blob.size], [8, blob.size]]) : pack([])
    const local = pack([[4, 0x04034b50], [2, version], ...shared, [2, localExtra.length]])
    parts.push(local, nameBytes, localExtra, blob)

    const wide: Field[] = [...(big ? ([[8, blob.size], [8, blob.size]] as Field[]) : []), ...(far ? ([[8, offset]] as Field[]) : [])]
    const extra = wide.length ? pack([[2, 1], [2, wide.length * 8], ...wide]) : pack([])
    const entry = pack([
      [4, 0x02014b50], [2, 45], [2, version], ...shared, [2, extra.length],
      [2, 0], [2, 0], [2, 0], [4, 0], [4, far ? MAX32 : offset],
    ])
    directory.push(entry, nameBytes, extra)
    directorySize += entry.length + nameBytes.length + extra.length
    offset += local.length + nameBytes.length + localExtra.length + blob.size
  }

  const count = inputs.length
  const end: BlobPart[] = []
  if (offset >= zip64From || directorySize >= zip64From || count >= MAX16) {
    end.push(
      pack([[4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, count], [8, count], [8, directorySize], [8, offset]]),
      pack([[4, 0x07064b50], [4, 0], [8, offset + directorySize], [4, 1]]),
    )
    end.push(pack([[4, 0x06054b50], [2, 0], [2, 0], [2, MAX16], [2, MAX16], [4, MAX32], [4, MAX32], [2, 0]]))
  } else {
    end.push(pack([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, directorySize], [4, offset], [2, 0]]))
  }
  return new Blob([...parts, ...directory, ...end], { type: 'application/octet-stream' })
}

export interface ZipEntry {
  size: number
  crc: number
  /** The entry's contents, still on disk. */
  open(): Promise<Blob>
}

const damaged = () => new FriendlyError("This doesn't look like a complete ClipVault backup. The file may be damaged or only partly downloaded.")

const viewOf = async (blob: Blob, from: number, to: number) => {
  if (from < 0 || to > blob.size) throw damaged()
  return new DataView(await blob.slice(from, to).arrayBuffer())
}

export async function readZip(zip: Blob): Promise<Map<string, ZipEntry>> {
  const tailStart = Math.max(0, zip.size - MAX16 - 22)
  const tail = await viewOf(zip, tailStart, zip.size)
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw damaged()

  let count = tail.getUint16(end + 10, true)
  let size = tail.getUint32(end + 12, true)
  let start = tail.getUint32(end + 16, true)
  if (count === MAX16 || size === MAX32 || start === MAX32) {
    const locatorAt = tailStart + end - 20
    const locator = await viewOf(zip, locatorAt, locatorAt + 20)
    if (locator.getUint32(0, true) !== 0x07064b50) throw damaged()
    const at = Number(locator.getBigUint64(8, true))
    const end64 = await viewOf(zip, at, at + 56)
    if (end64.getUint32(0, true) !== 0x06064b50) throw damaged()
    count = Number(end64.getBigUint64(32, true))
    size = Number(end64.getBigUint64(40, true))
    start = Number(end64.getBigUint64(48, true))
  }

  const dir = await viewOf(zip, start, start + size)
  const entries = new Map<string, ZipEntry>()
  let at = 0
  try {
    for (let i = 0; i < count; i++) {
      if (dir.getUint32(at, true) !== 0x02014b50) throw damaged()
      const method = dir.getUint16(at + 10, true)
      const crc = dir.getUint32(at + 16, true)
      let fileSize = dir.getUint32(at + 24, true)
      const nameLength = dir.getUint16(at + 28, true)
      const extraLength = dir.getUint16(at + 30, true)
      const commentLength = dir.getUint16(at + 32, true)
      let offset = dir.getUint32(at + 42, true)
      const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, nameLength))
      let extra = at + 46 + nameLength
      const extraEnd = extra + extraLength
      while (extra + 4 <= extraEnd) {
        const id = dir.getUint16(extra, true)
        const length = dir.getUint16(extra + 2, true)
        if (id === 1) {
          let p = extra + 4
          if (fileSize === MAX32) { fileSize = Number(dir.getBigUint64(p, true)); p += 8 }
          if (dir.getUint32(at + 20, true) === MAX32) p += 8
          if (offset === MAX32) offset = Number(dir.getBigUint64(p, true))
        }
        extra += 4 + length
      }
      if (method !== 0)
        throw new FriendlyError('This backup was unpacked and compressed again, so it can no longer be read. Use the original .clipvault file.')
      entries.set(name, {
        size: fileSize,
        crc,
        async open() {
          const local = await viewOf(zip, offset, offset + 30)
          const data = offset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
          if (data + fileSize > zip.size) throw damaged()
          return zip.slice(data, data + fileSize)
        },
      })
      at = extraEnd + commentLength
    }
  } catch (error) {
    throw error instanceof RangeError ? damaged() : error
  }
  return entries
}

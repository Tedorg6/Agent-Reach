import type { LibraryStorage } from '../storage/types'
import { describeError, FriendlyError, isAbort, storageFullMessage } from './errors'
import { fileExtension, safeFileName } from './format'
import { mergeTags } from './hashtags'
import { ORIENTATIONS, PLATFORMS, type HashtagGroup, type VideoMeta, type VideoRecord } from './types'
import { buildZip, crc32, readZip, type ZipEntry, type ZipInput } from './zip'

const MANIFEST = 'clipvault.json'
const VERSION = 1

interface ManifestVideo extends VideoRecord {
  file: string | null
  thumbnail: string | null
}

export interface Backup {
  exportedAt: number
  videos: ManifestVideo[]
  groups: HashtagGroup[]
  entries: Map<string, ZipEntry>
}

interface ProgressOptions {
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

export async function createBackup(storage: LibraryStorage, { onProgress, signal }: ProgressOptions = {}) {
  const [videos, groups] = await Promise.all([storage.listVideos(), storage.listGroups()])
  const inputs: ZipInput[] = []
  const missing: string[] = []
  const list: ManifestVideo[] = []
  for (const video of videos) {
    signal?.throwIfAborted()
    const file = await storage.getFile(video.id, video)
    const thumb = await storage.getThumbnail(video.id)
    const name = safeFileName(video.title, video.fileName)
    const ext = fileExtension(name)
    const entry: ManifestVideo = {
      ...video,
      file: file ? `videos/${name.slice(0, -ext.length - 1)} (${video.id.slice(0, 8)}).${ext}` : null,
      thumbnail: thumb ? `thumbnails/${video.id}.jpg` : null,
    }
    if (file) inputs.push({ name: entry.file!, blob: file })
    else missing.push(video.title)
    if (thumb) inputs.push({ name: entry.thumbnail!, blob: thumb })
    list.push(entry)
  }
  const manifest = JSON.stringify({ app: 'ClipVault', version: VERSION, exportedAt: Date.now(), videos: list, groups }, null, 2)
  inputs.unshift({ name: MANIFEST, blob: new Blob([manifest], { type: 'application/json' }) })
  const total = inputs.reduce((n, i) => n + i.blob.size, 0)
  const blob = await buildZip(inputs, { signal, onProgress: (bytes) => onProgress?.(bytes / total) })
  return { blob, count: videos.length, missing }
}

type Json = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function parseMeta(raw: unknown): VideoMeta | null {
  const m = raw as Json | null
  const [duration, width, height] = [number(m?.duration), number(m?.width), number(m?.height)]
  const orientation = ORIENTATIONS.find((o) => o === m?.orientation)
  return duration === null || !width || !height || !orientation ? null : { duration, width, height, orientation }
}

function parseVideo(raw: Json): ManifestVideo | null {
  const id = text(raw.id)
  if (!id) return null
  const addedAt = number(raw.addedAt) ?? Date.now()
  const used = raw.status === 'used'
  return {
    id,
    title: text(raw.title) || 'Untitled',
    description: text(raw.description),
    caption: text(raw.caption),
    hashtags: mergeTags([], strings(raw.hashtags)),
    platforms: PLATFORMS.filter((p) => strings(raw.platforms).includes(p)),
    notes: text(raw.notes),
    favorite: raw.favorite === true,
    status: used ? 'used' : 'ready',
    addedAt,
    usedAt: used ? (number(raw.usedAt) ?? addedAt) : null,
    updatedAt: number(raw.updatedAt) ?? addedAt,
    fileName: text(raw.fileName) || 'video.mp4',
    mimeType: text(raw.mimeType) || 'video/mp4',
    size: number(raw.size) ?? 0,
    meta: parseMeta(raw.meta),
    thumbVersion: number(raw.thumbVersion) ?? 1,
    file: text(raw.file) || null,
    thumbnail: text(raw.thumbnail) || null,
  }
}

export async function openBackup(file: Blob): Promise<Backup> {
  const entries = await readZip(file)
  const notOurs = () => new FriendlyError("This file isn't a ClipVault backup. Choose a file that ends in .clipvault.")
  const entry = entries.get(MANIFEST)
  if (!entry) throw notOurs()
  let manifest: Json
  try {
    manifest = JSON.parse(await (await entry.open()).text())
  } catch (error) {
    throw error instanceof FriendlyError ? error : notOurs()
  }
  if (manifest?.app !== 'ClipVault' || !Array.isArray(manifest.videos)) throw notOurs()
  if ((number(manifest.version) ?? 0) > VERSION)
    throw new FriendlyError('This backup was made by a newer version of ClipVault. Close and reopen the app to update it, then try again.')
  return {
    exportedAt: number(manifest.exportedAt) ?? 0,
    videos: manifest.videos.map((v) => parseVideo(v as Json)).filter((v) => v !== null),
    groups: (Array.isArray(manifest.groups) ? (manifest.groups as Json[]) : [])
      .map((g) => ({ id: text(g.id), name: text(g.name), tags: mergeTags([], strings(g.tags)) }))
      .filter((g) => g.id && g.name),
    entries,
  }
}

export interface RestoreResult {
  added: number
  replaced: number
  skipped: number
  /** Titles that could not be restored, with a plain explanation. */
  failed: { title: string; reason: string }[]
}

export async function restoreBackup(
  storage: LibraryStorage,
  backup: Backup,
  { replaceExisting, onProgress, signal }: ProgressOptions & { replaceExisting: boolean },
): Promise<RestoreResult> {
  const existing = new Map((await storage.listVideos()).map((v) => [v.id, v]))
  const result: RestoreResult = { added: 0, replaced: 0, skipped: 0, failed: [] }
  const work = backup.videos.filter((v) => replaceExisting || !existing.has(v.id))
  result.skipped = backup.videos.length - work.length

  const needed = work.filter((v) => !existing.has(v.id)).reduce((n, v) => n + v.size, 0)
  const space = await storage.usage()
  if (space && needed > space.available) throw new FriendlyError(storageFullMessage(needed, space.available))

  const total = work.reduce((n, v) => n + v.size, 0) || 1
  let done = 0
  await storage.whileWriting(async () => {
    for (const { file, thumbnail, ...video } of work) {
      signal?.throwIfAborted()
      const current = existing.get(video.id)
      let wroteFile = false
      try {
        // A saved file never changes, so only fetch it from the backup when it isn't here.
        if (!current || !(await storage.getFile(video.id, current))) {
          const entry = file ? backup.entries.get(file) : undefined
          if (entry) {
            const blob = await entry.open()
            await verify(blob, entry.crc, signal)
            wroteFile = true
            await storage.writeFile(video.id, blob, { signal, onProgress: (b) => onProgress?.((done + b) / total) })
          }
        }
        const thumbEntry = thumbnail ? backup.entries.get(thumbnail) : undefined
        const thumb = thumbEntry ? new Blob([await (await thumbEntry.open()).arrayBuffer()], { type: 'image/jpeg' }) : null
        await storage.putVideo({ ...video, thumbVersion: Math.max(video.thumbVersion, (current?.thumbVersion ?? 0) + 1) }, thumb)
        if (current) result.replaced++
        else result.added++
      } catch (error) {
        if (wroteFile && !current) await storage.deleteFile(video.id).catch(() => {})
        if (isAbort(error)) throw error
        result.failed.push({ title: video.title, reason: describeError(error) })
      }
      done += video.size
      onProgress?.(done / total)
    }
    const groups = await storage.listGroups()
    for (const group of backup.groups) {
      const same = groups.find((g) => g.id === group.id || g.name.toLowerCase() === group.name.toLowerCase())
      if (!same) await storage.putGroup(group)
      else if (replaceExisting) await storage.putGroup({ ...group, id: same.id })
    }
  })
  return result
}

async function verify(blob: Blob, expected: number, signal?: AbortSignal) {
  let crc = 0
  for (let at = 0; at < blob.size; at += 4 * 1024 * 1024) {
    signal?.throwIfAborted()
    crc = crc32(new Uint8Array(await blob.slice(at, at + 4 * 1024 * 1024).arrayBuffer()), crc)
  }
  if (crc !== expected) throw new FriendlyError('This video is damaged inside the backup file.')
}

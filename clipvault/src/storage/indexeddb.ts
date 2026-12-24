import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { FriendlyError } from '../lib/errors'
import type { DraftRecord, HashtagGroup, VideoRecord } from '../lib/types'
import type { LibraryStorage, SettingsMap, WriteOptions } from './types'

interface Schema extends DBSchema {
  videos: { key: string; value: VideoRecord }
  thumbs: { key: string; value: Blob }
  /** Video files, split into pieces so progress is real and memory use stays low. */
  chunks: { key: [string, number]; value: Blob }
  drafts: { key: string; value: DraftRecord }
  groups: { key: string; value: HashtagGroup }
  settings: { key: string; value: unknown }
}

const CHUNK_SIZE = 4 * 1024 * 1024
const WRITE_LOCK = 'clipvault-writing'
const piecesOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])

export class IndexedDbStorage implements LibraryStorage {
  private opening: Promise<IDBPDatabase<Schema>> | null = null
  private channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('clipvault') : null

  private db() {
    this.opening ??= openDB<Schema>('clipvault', 1, {
      upgrade(db) {
        db.createObjectStore('videos', { keyPath: 'id' })
        db.createObjectStore('thumbs')
        db.createObjectStore('chunks')
        db.createObjectStore('drafts', { keyPath: 'id' })
        db.createObjectStore('groups', { keyPath: 'id' })
        db.createObjectStore('settings')
      },
      blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
      // Phones may close the database in the background. Reopen it on next use.
      terminated: () => (this.opening = null),
    }).catch((error) => {
      this.opening = null
      throw error
    })
    return this.opening
  }

  private changed() {
    this.channel?.postMessage('changed')
  }

  async listVideos() {
    return (await this.db()).getAll('videos')
  }

  async updateVideos(ids: string[], change: (video: VideoRecord) => VideoRecord, thumb?: Blob) {
    const tx = (await this.db()).transaction(['videos', 'thumbs'], 'readwrite')
    const saved: VideoRecord[] = []
    const work = (async () => {
      for (const id of ids) {
        const video = await tx.objectStore('videos').get(id)
        if (!video) continue
        const next = { ...change(video), updatedAt: Date.now() }
        void tx.objectStore('videos').put(next)
        if (thumb) void tx.objectStore('thumbs').put(thumb, id)
        saved.push(next)
      }
    })()
    await Promise.all([work, tx.done])
    this.changed()
    return saved
  }

  async putVideo(video: VideoRecord, thumb: Blob | null) {
    const tx = (await this.db()).transaction(['videos', 'thumbs'], 'readwrite')
    void tx.objectStore('videos').put(video)
    if (thumb) void tx.objectStore('thumbs').put(thumb, video.id)
    await tx.done
    this.changed()
  }

  async deleteVideos(ids: string[]) {
    const tx = (await this.db()).transaction(['videos', 'thumbs', 'chunks'], 'readwrite')
    for (const id of ids) {
      void tx.objectStore('videos').delete(id)
      void tx.objectStore('thumbs').delete(id)
      void tx.objectStore('chunks').delete(piecesOf(id))
    }
    await tx.done
    this.changed()
  }

  async getThumbnail(id: string) {
    return (await (await this.db()).get('thumbs', id)) ?? null
  }

  async getFile(id: string, info: { size: number; mimeType: string }) {
    const pieces = await (await this.db()).getAll('chunks', piecesOf(id))
    const file = new Blob(pieces, { type: info.mimeType })
    return file.size === info.size && info.size > 0 ? file : null
  }

  async writeFile(id: string, file: Blob, { onProgress, signal }: WriteOptions = {}) {
    const db = await this.db()
    await db.delete('chunks', piecesOf(id))
    for (let at = 0, index = 0; at < file.size; at += CHUNK_SIZE, index++) {
      signal?.throwIfAborted()
      const bytes = await file.slice(at, at + CHUNK_SIZE).arrayBuffer()
      signal?.throwIfAborted()
      await db.put('chunks', new Blob([bytes]), [id, index])
      onProgress?.(Math.min(at + CHUNK_SIZE, file.size))
    }
  }

  async deleteFile(id: string) {
    await (await this.db()).delete('chunks', piecesOf(id))
  }

  async listDrafts() {
    return (await (await this.db()).getAll('drafts')).sort((a, b) => a.createdAt - b.createdAt)
  }

  async putDraft(draft: DraftRecord) {
    await (await this.db()).put('drafts', draft)
  }

  async commitDraft(video: VideoRecord, thumb: Blob | null) {
    const tx = (await this.db()).transaction(['videos', 'thumbs', 'drafts'], 'readwrite')
    const work = (async () => {
      if (!(await tx.objectStore('drafts').getKey(video.id))) {
        tx.abort()
        throw new FriendlyError('This video was already saved or discarded in another window.')
      }
      void tx.objectStore('videos').put(video)
      if (thumb) void tx.objectStore('thumbs').put(thumb, video.id)
      void tx.objectStore('drafts').delete(video.id)
    })()
    const [result, done] = await Promise.allSettled([work, tx.done])
    if (result.status === 'rejected') throw result.reason
    if (done.status === 'rejected') throw done.reason
    this.changed()
  }

  async deleteDraft(id: string) {
    const tx = (await this.db()).transaction(['drafts', 'chunks'], 'readwrite')
    void tx.objectStore('drafts').delete(id)
    void tx.objectStore('chunks').delete(piecesOf(id))
    await tx.done
    this.changed()
  }

  async listGroups() {
    return (await this.db()).getAll('groups')
  }

  async putGroup(group: HashtagGroup) {
    await (await this.db()).put('groups', group)
    this.changed()
  }

  async deleteGroup(id: string) {
    await (await this.db()).delete('groups', id)
    this.changed()
  }

  async getSetting<K extends keyof SettingsMap>(key: K) {
    return (await (await this.db()).get('settings', key)) as SettingsMap[K] | undefined
  }

  async setSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
    await (await this.db()).put('settings', value, key)
    this.changed()
  }

  async usage() {
    const estimate = await navigator.storage?.estimate?.()
    if (!estimate?.quota) return null
    const used = estimate.usage ?? 0
    return { used, available: Math.max(0, estimate.quota - used) }
  }

  async isPersistent() {
    return (await navigator.storage?.persisted?.()) ?? false
  }

  async requestPersistence() {
    return (await navigator.storage?.persist?.()) ?? false
  }

  whileWriting<T>(work: () => Promise<T>): Promise<T> {
    if (!navigator.locks) return work()
    return navigator.locks.request(WRITE_LOCK, { mode: 'shared' }, work) as Promise<T>
  }

  async cleanUp() {
    const sweep = async () => {
      const tx = (await this.db()).transaction(['videos', 'drafts', 'chunks'], 'readwrite')
      const [videos, drafts, pieces] = await Promise.all([
        tx.objectStore('videos').getAllKeys(),
        tx.objectStore('drafts').getAllKeys(),
        tx.objectStore('chunks').getAllKeys(),
      ])
      const wanted = new Set([...videos, ...drafts])
      for (const id of new Set(pieces.map(([id]) => id))) if (!wanted.has(id)) void tx.objectStore('chunks').delete(piecesOf(id))
      await tx.done
    }
    if (!navigator.locks) return
    // Skip if any window is part way through writing a file.
    await navigator.locks.request(WRITE_LOCK, { ifAvailable: true }, async (lock) => {
      if (lock) await sweep()
    })
  }

  onExternalChange(callback: () => void) {
    this.channel?.addEventListener('message', callback)
    return () => this.channel?.removeEventListener('message', callback)
  }
}

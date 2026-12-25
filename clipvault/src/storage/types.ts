import type { DraftRecord, HashtagGroup, VideoRecord } from '../lib/types'

export interface SettingsMap {
  theme: 'light' | 'dark' | 'system'
  lastBackupAt: number
}

export interface WriteOptions {
  onProgress?: (bytes: number) => void
  signal?: AbortSignal
}

/**
 * Everything the app needs from storage. The interface only ever talks to this, so a cloud
 * version can be added by writing another class with the same methods (see storage/index.ts).
 */
export interface LibraryStorage {
  listVideos(): Promise<VideoRecord[]>
  /** Reads, changes and writes each video in one step. Returns the saved records. */
  updateVideos(ids: string[], change: (video: VideoRecord) => VideoRecord, thumb?: Blob): Promise<VideoRecord[]>
  /** Adds or replaces a video's details and thumbnail. Its file is written separately, first. */
  putVideo(video: VideoRecord, thumb: Blob | null): Promise<void>
  deleteVideos(ids: string[]): Promise<void>

  getThumbnail(id: string): Promise<Blob | null>
  /** The original file, or null if it is missing or incomplete. */
  getFile(id: string, info: { size: number; mimeType: string }): Promise<Blob | null>
  writeFile(id: string, file: Blob, options?: WriteOptions): Promise<void>
  deleteFile(id: string): Promise<void>

  listDrafts(): Promise<DraftRecord[]>
  putDraft(draft: DraftRecord): Promise<void>
  /** Turns a draft into a video in one step, so it can never be half saved. */
  commitDraft(video: VideoRecord, thumb: Blob | null): Promise<void>
  /** Removes a draft and its file. */
  deleteDraft(id: string): Promise<void>

  listGroups(): Promise<HashtagGroup[]>
  putGroup(group: HashtagGroup): Promise<void>
  deleteGroup(id: string): Promise<void>

  getSetting<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K] | undefined>
  setSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]): Promise<void>

  usage(): Promise<{ used: number; available: number } | null>
  isPersistent(): Promise<boolean>
  requestPersistence(): Promise<boolean>

  /** Runs work that writes files before their details, protected from cleanUp. */
  whileWriting<T>(work: () => Promise<T>): Promise<T>
  /** Removes file data left behind by an interrupted add or restore. */
  cleanUp(): Promise<void>
  /** Called when another tab or window changes the library. */
  onExternalChange(callback: () => void): () => void
}

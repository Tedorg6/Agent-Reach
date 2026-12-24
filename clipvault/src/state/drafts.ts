/** Videos being added: copying their files into storage and holding what has been typed so far. */
import { describeError, FriendlyError, isAbort, storageFullMessage } from '../lib/errors'
import { fileExtension, titleFromFileName } from '../lib/format'
import { emptyDetails, type DraftRecord, type VideoDetails, type VideoRecord } from '../lib/types'
import { isVideoFile, readVideo, videoType } from '../lib/video'
import { storage } from '../storage'
import { createStore } from './create-store'
import { addToLibrary } from './library'

export interface Draft extends DraftRecord {
  file: File | null
  upload: 'waiting' | 'copying' | 'done' | 'failed' | 'missing'
  /** Bytes stored so far. */
  copied: number
  error: string | null
  /** False when this browser cannot decode the video. It can still be stored. */
  playable: boolean | null
}

export const drafts = createStore<{ list: Draft[]; rejected: string[] }>({ list: [], rejected: [] })

const aborts = new Map<string, AbortController>()
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
export const findDraft = (id: string) => drafts.get().list.find((d) => d.id === id)

function patch(id: string, change: Partial<Draft>) {
  drafts.set({ list: drafts.get().list.map((d) => (d.id === id ? { ...d, ...change } : d)) })
}

const toRecord = ({ id, details, meta, thumb, complete, createdAt, fileName, mimeType, size }: Draft): DraftRecord => ({
  id, details, meta, thumb, complete, createdAt, fileName, mimeType, size,
})

async function persist(id: string) {
  clearTimeout(saveTimers.get(id))
  saveTimers.delete(id)
  const draft = findDraft(id)
  if (draft) await storage.putDraft(toRecord(draft))
}

function persistSoon(id: string) {
  clearTimeout(saveTimers.get(id))
  saveTimers.set(id, setTimeout(() => persist(id).catch(() => {}), 300))
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') for (const id of saveTimers.keys()) persist(id).catch(() => {})
})

function rejection(file: File): string | null {
  if (!isVideoFile(file)) {
    const ext = fileExtension(file.name)
    return `“${file.name}” isn't a video${ext ? ` (it's a .${ext} file)` : ''}. ClipVault stores video files such as MP4, MOV and WebM.`
  }
  if (!file.size) return `“${file.name}” is empty. If it's stored in the cloud, download it to this device first.`
  return null
}

let createdAt = 0

export function addFiles(files: File[]) {
  const rejected: string[] = []
  const added: Draft[] = []
  for (const file of files) {
    const problem = rejection(file)
    if (problem) {
      rejected.push(problem)
      continue
    }
    createdAt = Math.max(Date.now(), createdAt + 1)
    added.push({
      id: crypto.randomUUID(),
      details: { ...emptyDetails(), title: titleFromFileName(file.name) },
      fileName: file.name,
      mimeType: videoType(file),
      size: file.size,
      meta: null,
      thumb: null,
      complete: false,
      createdAt,
      file,
      upload: 'waiting',
      copied: 0,
      error: null,
      playable: null,
    })
  }
  drafts.set({ list: [...drafts.get().list, ...added], rejected })
  if (added.length) {
    void storage.requestPersistence().catch(() => {})
    void runQueue()
  }
}

let running = false
async function runQueue() {
  if (running) return
  running = true
  try {
    for (let next; (next = drafts.get().list.find((d) => d.upload === 'waiting' && d.file)); ) await copyIn(next.id, next.file!)
  } finally {
    running = false
  }
}

async function copyIn(id: string, file: File) {
  const abort = new AbortController()
  aborts.set(id, abort)
  patch(id, { upload: 'copying', copied: 0, error: null })
  try {
    if (findDraft(id)?.playable == null) {
      try {
        const { meta, thumb } = await readVideo(file)
        patch(id, { meta, thumb: findDraft(id)?.thumb ?? thumb, playable: true })
      } catch {
        patch(id, { playable: false })
      }
    }
    abort.signal.throwIfAborted()
    const space = await storage.usage().catch(() => null)
    if (space && file.size > space.available) throw new FriendlyError(storageFullMessage(file.size, space.available))
    await persist(id)
    await storage.writeFile(id, file, { signal: abort.signal, onProgress: (copied) => patch(id, { copied }) })
    patch(id, { complete: true, upload: 'done' })
    await persist(id)
  } catch (error) {
    if (!isAbort(error)) patch(id, { complete: false, upload: 'failed', error: describeError(error) })
  } finally {
    aborts.delete(id)
    // Removed while copying: clear whatever was written.
    if (!findDraft(id)) await storage.deleteDraft(id).catch(() => {})
  }
}

export const clearRejected = () => drafts.set({ rejected: [] })

export function updateDraft(id: string, change: Partial<VideoDetails>) {
  const draft = findDraft(id)
  if (!draft) return
  patch(id, { details: { ...draft.details, ...change } })
  persistSoon(id)
}

export function setDraftThumb(id: string, thumb: Blob) {
  patch(id, { thumb })
  persistSoon(id)
}

export function retryUpload(id: string) {
  patch(id, { upload: 'waiting', error: null })
  void runQueue()
}

/** Gives an interrupted draft its file again, keeping everything typed. Returns a problem, if any. */
export function reattachFile(id: string, file: File): string | null {
  const problem = rejection(file)
  if (problem) return problem
  patch(id, {
    file, fileName: file.name, mimeType: videoType(file), size: file.size,
    meta: null, thumb: null, playable: null, complete: false, upload: 'waiting', copied: 0, error: null,
  })
  void runQueue()
  return null
}

export async function discardDraft(id: string) {
  clearTimeout(saveTimers.get(id))
  saveTimers.delete(id)
  drafts.set({ list: drafts.get().list.filter((d) => d.id !== id) })
  aborts.get(id)?.abort()
  if (!aborts.has(id)) await storage.deleteDraft(id).catch(() => {})
}

export const discardAllDrafts = () => Promise.all(drafts.get().list.map((d) => discardDraft(d.id)))

/** Saves one finished draft into the library. On failure the draft stays, with an explanation. */
export async function saveDraft(id: string): Promise<boolean> {
  const draft = findDraft(id)
  if (!draft?.complete) return false
  clearTimeout(saveTimers.get(id))
  saveTimers.delete(id)
  const now = Date.now()
  const video: VideoRecord = {
    ...draft.details,
    title: draft.details.title.trim(),
    id,
    fileName: draft.fileName,
    mimeType: draft.mimeType,
    size: draft.size,
    meta: draft.meta,
    status: 'ready',
    addedAt: now,
    usedAt: null,
    updatedAt: now,
    thumbVersion: 1,
  }
  try {
    await storage.commitDraft(video, draft.thumb)
    addToLibrary(video)
    drafts.set({ list: drafts.get().list.filter((d) => d.id !== id) })
    return true
  } catch (error) {
    patch(id, { error: describeError(error) })
    return false
  }
}

/** Brings back drafts from an earlier visit. */
export async function loadDrafts() {
  const saved = await storage.listDrafts()
  const known = new Set(drafts.get().list.map((d) => d.id))
  const restored = saved
    .filter((d) => !known.has(d.id))
    .map((d): Draft => ({
      ...d,
      file: null,
      upload: d.complete ? 'done' : 'missing',
      copied: d.complete ? d.size : 0,
      error: null,
      playable: d.complete ? d.meta !== null : null,
    }))
  drafts.set({ list: [...restored, ...drafts.get().list] })
}

/** Drops restored drafts that another window has since saved or discarded. */
export async function syncDrafts() {
  const ids = new Set((await storage.listDrafts()).map((d) => d.id))
  const { list } = drafts.get()
  const kept = list.filter((d) => d.file || ids.has(d.id))
  if (kept.length !== list.length) drafts.set({ list: kept })
}

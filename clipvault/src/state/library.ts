import { useMemo } from 'react'
import { describeError } from '../lib/errors'
import { defaultView, type ViewState } from '../lib/filter'
import { plural } from '../lib/format'
import { countTags } from '../lib/hashtags'
import type { HashtagGroup, Status, ThemeSetting, VideoDetails, VideoRecord } from '../lib/types'
import { storage } from '../storage'
import { createStore } from './create-store'
import { showToast } from './toasts'

/** How long a card takes to fill its check and slide away. Matches .card-leaving in styles.css. */
export const LEAVE_MS = 400

interface LibraryState {
  phase: 'loading' | 'ready' | 'error'
  videos: VideoRecord[]
  groups: HashtagGroup[]
  theme: ThemeSetting
  lastBackupAt: number | null
  /** Cards still sliding away, as they looked before they moved. Their real status has already changed. */
  leaving: ReadonlyMap<string, VideoRecord>
  views: Record<Status, ViewState>
}

export const library = createStore<LibraryState>({
  phase: 'loading',
  videos: [],
  groups: [],
  theme: 'system',
  lastBackupAt: null,
  leaving: new Map(),
  views: { ready: defaultView('newest'), used: defaultView('used-newest') },
})

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export async function loadLibrary() {
  try {
    const [videos, groups, theme, lastBackupAt] = await Promise.all([
      storage.listVideos(),
      storage.listGroups(),
      storage.getSetting('theme'),
      storage.getSetting('lastBackupAt'),
    ])
    groups.sort((a, b) => a.name.localeCompare(b.name))
    library.set({ phase: 'ready', videos, groups, theme: theme ?? 'system', lastBackupAt: lastBackupAt ?? null })
    applyTheme()
  } catch {
    if (library.get().phase !== 'ready') library.set({ phase: 'error' })
  }
}

// ---- Theme

export function applyTheme() {
  const { theme } = library.get()
  const light = theme === 'light' || (theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = light ? '#F7F6F3' : '#141210'
  try {
    localStorage.setItem('clipvault-theme', theme)
  } catch {
    // Only used to avoid a flash of the wrong theme on opening.
  }
}

export async function setTheme(theme: ThemeSetting) {
  library.set({ theme })
  applyTheme()
  await storage.setSetting('theme', theme).catch((e) => showToast(describeError(e), { tone: 'error' }))
}

export async function setLastBackup(time: number) {
  library.set({ lastBackupAt: time })
  await storage.setSetting('lastBackupAt', time)
}

// ---- Videos

function replace(records: VideoRecord[]) {
  const byId = new Map(records.map((v) => [v.id, v]))
  library.set({ videos: library.get().videos.map((v) => byId.get(v.id) ?? v) })
}

/** Shows the change straight away, saves it, and puts things back if saving fails. */
async function change(ids: string[], update: (v: VideoRecord) => VideoRecord): Promise<boolean> {
  const wanted = new Set(ids)
  const before = library.get().videos.filter((v) => wanted.has(v.id))
  replace(before.map(update))
  try {
    replace(await storage.updateVideos(ids, update))
    return true
  } catch (error) {
    replace(before)
    setLeaving((map) => ids.forEach((id) => map.delete(id)))
    showToast(describeError(error), { tone: 'error' })
    return false
  }
}

function setLeaving(edit: (map: Map<string, VideoRecord>) => void) {
  const map = new Map(library.get().leaving)
  edit(map)
  library.set({ leaving: map })
}

export async function moveVideos(ids: string[], to: Status) {
  const before = library.get().videos.filter((v) => ids.includes(v.id) && v.status !== to)
  if (!before.length) return
  const moved = before.map((v) => v.id)
  if (!reducedMotion()) {
    setLeaving((map) => before.forEach((v) => map.set(v.id, v)))
    setTimeout(() => setLeaving((map) => before.forEach((v) => map.get(v.id) === v && map.delete(v.id))), LEAVE_MS)
  }
  const usedAt = to === 'used' ? Date.now() : null
  if (!(await change(moved, (v) => ({ ...v, status: to, usedAt })))) return

  const name = to === 'used' ? 'Used' : 'Ready'
  showToast(before.length === 1 ? `Moved to ${name}` : `Moved ${plural(before.length, 'video')} to ${name}`, {
    tone: to === 'used' ? 'used' : 'plain',
    action: {
      label: 'Undo',
      run: () => {
        const original = new Map(before.map((v) => [v.id, v]))
        setLeaving((map) => moved.forEach((id) => map.delete(id)))
        void change(moved, (v) => ({ ...v, status: original.get(v.id)!.status, usedAt: original.get(v.id)!.usedAt }))
      },
    },
  })
}

export const markUsed = (id: string) => void moveVideos([id], 'used')
export const moveToReady = (id: string) => void moveVideos([id], 'ready')

export const toggleFavorite = (id: string) => {
  const favorite = !library.get().videos.find((v) => v.id === id)?.favorite
  void change([id], (v) => ({ ...v, favorite }))
}

/** Throws if it cannot be saved, so the form can keep what was typed. */
export async function saveDetails(id: string, details: VideoDetails, thumb: Blob | null) {
  const saved = await storage.updateVideos(
    [id],
    (v) => ({ ...v, ...details, thumbVersion: v.thumbVersion + (thumb ? 1 : 0) }),
    thumb ?? undefined,
  )
  replace(saved)
}

export async function deleteVideos(ids: string[]): Promise<boolean> {
  try {
    await storage.deleteVideos(ids)
    const gone = new Set(ids)
    library.set({ videos: library.get().videos.filter((v) => !gone.has(v.id)) })
    showToast(`Deleted ${plural(ids.length, 'video')}`)
    return true
  } catch (error) {
    showToast(describeError(error), { tone: 'error' })
    return false
  }
}

export const addToLibrary = (video: VideoRecord) => library.set({ videos: [...library.get().videos.filter((v) => v.id !== video.id), video] })

// ---- Views and hashtags

export function setView(status: Status, patch: Partial<ViewState>) {
  const { views } = library.get()
  library.set({ views: { ...views, [status]: { ...views[status], ...patch } } })
}

export function clearFilters(status: Status) {
  setView(status, defaultView(library.get().views[status].sort))
}

export function useKnownTags(): string[] {
  const videos = library.use((s) => s.videos)
  const groups = library.use((s) => s.groups)
  return useMemo(() => countTags([...videos.map((v) => v.hashtags), ...groups.map((g) => g.tags)]), [videos, groups])
}

export async function saveGroup(group: HashtagGroup) {
  await storage.putGroup(group)
  const groups = [...library.get().groups.filter((g) => g.id !== group.id), group]
  library.set({ groups: groups.sort((a, b) => a.name.localeCompare(b.name)) })
}

export async function removeGroup(id: string) {
  await storage.deleteGroup(id)
  library.set({ groups: library.get().groups.filter((g) => g.id !== id) })
}

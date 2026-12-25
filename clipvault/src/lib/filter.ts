import type { Orientation, Platform, VideoRecord } from './types'

export type SortKey = 'newest' | 'oldest' | 'title' | 'shortest' | 'longest' | 'used-newest' | 'used-oldest'

export interface ViewState {
  search: string
  platforms: Platform[]
  hashtags: string[]
  orientations: Orientation[]
  favorites: boolean
  sort: SortKey
}

export const defaultView = (sort: SortKey): ViewState => ({
  search: '',
  platforms: [],
  hashtags: [],
  orientations: [],
  favorites: false,
  sort,
})

export const filterCount = (v: ViewState) =>
  v.platforms.length + v.hashtags.length + v.orientations.length + (v.favorites ? 1 : 0)

export const isNarrowed = (v: ViewState) => v.search.trim() !== '' || filterCount(v) > 0

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const searchText = new WeakMap<VideoRecord, string>()
function haystack(video: VideoRecord): string {
  let text = searchText.get(video)
  if (text === undefined) {
    text = fold([video.title, video.description, video.caption, video.hashtags.join(' '), video.notes].join('\n'))
    searchText.set(video, text)
  }
  return text
}

/** Within one kind of filter any choice may match; different kinds must all match. */
export function filterVideos(videos: VideoRecord[], view: ViewState): VideoRecord[] {
  const words = fold(view.search).split(/\s+/).filter(Boolean)
  const tags = new Set(view.hashtags.map((t) => t.toLowerCase()))
  return videos.filter(
    (v) =>
      (!view.favorites || v.favorite) &&
      (!view.platforms.length || view.platforms.some((p) => v.platforms.includes(p))) &&
      (!view.orientations.length || (v.meta !== null && view.orientations.includes(v.meta.orientation))) &&
      (!tags.size || v.hashtags.some((t) => tags.has(t.toLowerCase()))) &&
      words.every((w) => haystack(v).includes(w)),
  )
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

const compare: Record<SortKey, (a: VideoRecord, b: VideoRecord) => number> = {
  newest: (a, b) => b.addedAt - a.addedAt,
  oldest: (a, b) => a.addedAt - b.addedAt,
  title: (a, b) => collator.compare(a.title, b.title),
  // Videos of unknown length always go last.
  shortest: (a, b) => (a.meta?.duration ?? Infinity) - (b.meta?.duration ?? Infinity) || 0,
  longest: (a, b) => (b.meta?.duration ?? -1) - (a.meta?.duration ?? -1),
  'used-newest': (a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0),
  'used-oldest': (a, b) => (a.usedAt ?? 0) - (b.usedAt ?? 0),
}

export function sortVideos(videos: VideoRecord[], sort: SortKey): VideoRecord[] {
  return [...videos].sort((a, b) => compare[sort](a, b) || b.addedAt - a.addedAt || (a.id < b.id ? -1 : 1))
}

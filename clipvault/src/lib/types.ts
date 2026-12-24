export const PLATFORMS = ['tiktok', 'instagram', 'youtube', 'facebook', 'other'] as const
export type Platform = (typeof PLATFORMS)[number]
export const PLATFORM_LABEL: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  facebook: 'Facebook',
  other: 'Other',
}

export const ORIENTATIONS = ['vertical', 'horizontal', 'square'] as const
export type Orientation = (typeof ORIENTATIONS)[number]
export const ORIENTATION_LABEL: Record<Orientation, string> = {
  vertical: 'Vertical',
  horizontal: 'Horizontal',
  square: 'Square',
}

export type Status = 'ready' | 'used'
export type ThemeSetting = 'light' | 'dark' | 'system'

/** The parts of a video the person types or picks. */
export interface VideoDetails {
  title: string
  description: string
  caption: string
  hashtags: string[]
  platforms: Platform[]
  notes: string
  favorite: boolean
}

/** What we learn by reading the file. Null when this browser cannot decode it. */
export interface VideoMeta {
  duration: number
  width: number
  height: number
  orientation: Orientation
}

export interface FileInfo {
  fileName: string
  mimeType: string
  size: number
}

export interface VideoRecord extends VideoDetails, FileInfo {
  id: string
  /** The only thing that decides which screen a video is on, so it can never be on both. */
  status: Status
  addedAt: number
  usedAt: number | null
  updatedAt: number
  meta: VideoMeta | null
  /** Goes up when the thumbnail changes, so cached images are refreshed. */
  thumbVersion: number
}

/** A video being added. Kept in storage so typing survives a crash or closed tab. */
export interface DraftRecord extends FileInfo {
  id: string
  details: VideoDetails
  meta: VideoMeta | null
  thumb: Blob | null
  /** True once every byte of the file is safely stored. */
  complete: boolean
  createdAt: number
}

export interface HashtagGroup {
  id: string
  name: string
  tags: string[]
}

export const emptyDetails = (): VideoDetails => ({
  title: '',
  description: '',
  caption: '',
  hashtags: [],
  platforms: [],
  notes: '',
  favorite: false,
})

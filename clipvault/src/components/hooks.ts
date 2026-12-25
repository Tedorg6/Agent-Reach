import { useEffect, useState } from 'react'
import type { VideoRecord } from '../lib/types'
import { storage } from '../storage'

export function useObjectUrl(blob: Blob | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

/** Recently shown thumbnails. The oldest are released so a large library stays light. */
const thumbs = new Map<string, string>()
const THUMB_LIMIT = 300

export function useThumbnail(video: Pick<VideoRecord, 'id' | 'thumbVersion'>): { url: string | undefined; loaded: boolean } {
  const key = `${video.id}:${video.thumbVersion}`
  const [state, setState] = useState(() => ({ key, url: thumbs.get(key), loaded: thumbs.has(key) }))
  useEffect(() => {
    const cached = thumbs.get(key)
    if (cached) {
      thumbs.delete(key)
      thumbs.set(key, cached)
      setState({ key, url: cached, loaded: true })
      return
    }
    let current = true
    storage.getThumbnail(video.id).catch(() => null).then((blob) => {
      if (!current) return
      let url = thumbs.get(key)
      if (!url && blob) {
        thumbs.set(key, (url = URL.createObjectURL(blob)))
        if (thumbs.size > THUMB_LIMIT) {
          const [oldest, old] = thumbs.entries().next().value!
          URL.revokeObjectURL(old)
          thumbs.delete(oldest)
        }
      }
      setState({ key, url, loaded: true })
    })
    return () => void (current = false)
  }, [key, video.id])
  return state.key === key ? state : { url: undefined, loaded: false }
}

export type FileState = { phase: 'loading' } | { phase: 'ready'; file: Blob } | { phase: 'missing' }

/** Loads the full video, only while it is needed. */
export function useVideoFile(video: Pick<VideoRecord, 'id' | 'size' | 'mimeType'> | null): FileState {
  const [state, setState] = useState<FileState>({ phase: 'loading' })
  const { id, size, mimeType } = video ?? {}
  useEffect(() => {
    setState({ phase: 'loading' })
    if (!id) return
    let current = true
    storage.getFile(id, { size: size!, mimeType: mimeType! }).catch(() => null).then((file) => {
      if (current) setState(file ? { phase: 'ready', file } : { phase: 'missing' })
    })
    return () => void (current = false)
  }, [id, size, mimeType])
  return state
}

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

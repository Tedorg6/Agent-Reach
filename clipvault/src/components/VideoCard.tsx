import { Check, FileVideo, Heart, Undo2 } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import { formatDate, formatDuration } from '../lib/format'
import type { VideoRecord } from '../lib/types'
import { markUsed, moveToReady, toggleFavorite } from '../state/library'
import { storage } from '../storage'
import { useObjectUrl, useThumbnail } from './hooks'
import { PlatformIcon } from './PlatformIcon'

/** Height of everything under the thumbnail, in rem. The grid needs to know it ahead of time. */
export const CARD_BODY = { ready: 7.75, used: 12.25 }

interface Props {
  video: VideoRecord
  leaving: boolean
  selecting: boolean
  selected: boolean
  onOpen: (id: string) => void
  onSelect: (id: string) => void
}

export const VideoCard = memo(function VideoCard({ video, leaving, selecting, selected, onOpen, onSelect }: Props) {
  const used = video.status === 'used'
  const [hovering, setHovering] = useState(false)
  const firstLine = video.caption.split('\n').find((l) => l.trim())?.trim()
  const extra = video.hashtags.length - 3

  return (
    <div className={`h-full ${leaving ? (used ? 'card-back' : 'card-leaving') : ''}`}>
      <article
        className={`card group relative flex h-full flex-col rounded-2xl bg-surface shadow-card transition-shadow duration-150 dark:ring-1 dark:ring-line ${selected ? 'outline-3 outline-accent' : ''}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHovering(true)}
        onPointerLeave={() => setHovering(false)}
      >
        <div className={`relative aspect-4/5 shrink-0 overflow-hidden rounded-t-2xl bg-sunk transition-[filter,opacity] duration-200 ${used ? 'opacity-80 saturate-50 group-hover:opacity-100 group-hover:saturate-100' : ''}`}>
          <Thumbnail video={video} />
          {hovering && !selecting && !leaving && video.meta && <HoverPreview video={video} />}
          {video.meta && (
            <span className="absolute bottom-2 left-2 rounded-md bg-film/85 px-1.5 py-0.5 text-xs font-semibold text-on-film tabular-nums">
              <span className="sr-only">Length </span>{formatDuration(video.meta.duration)}
            </span>
          )}
        </div>

        <div className={`flex min-h-0 flex-1 flex-col px-3 pt-3 pb-3 ${used ? 'text-muted' : ''}`}>
          <h3 className="font-sans text-[0.9375rem] leading-5 font-semibold">
            {/* Stretches over the whole card, so anywhere opens it. */}
            <button
              type="button"
              data-open={video.id}
              className="block w-full truncate text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
              aria-pressed={selecting ? selected : undefined}
              onClick={() => (selecting ? onSelect(video.id) : onOpen(video.id))}
            >
              {selecting && <span className="sr-only">Select </span>}{video.title}
            </button>
          </h3>
          <p className="mt-1 truncate text-[0.8125rem] leading-5 text-muted">{firstLine ?? 'No caption yet'}</p>
          <p className="mt-1 flex h-5 gap-1.5 text-[0.8125rem] leading-5 font-medium">
            <span className="truncate">{video.hashtags.slice(0, 3).join(' ')}</span>
            {extra > 0 && <span className="shrink-0 text-muted" aria-label={`and ${extra} more hashtags`}>+{extra}</span>}
          </p>
          <div className="mt-2 flex h-4 items-center gap-2 text-muted">
            {video.platforms.map((p) => <PlatformIcon key={p} platform={p} label />)}
          </div>
          {used && (
            <>
              <p className="mt-2 flex items-center gap-1 text-xs leading-5 font-medium whitespace-nowrap sm:gap-1.5 sm:text-[0.8125rem]">
                <Check size={14} strokeWidth={3} aria-hidden className="shrink-0 text-used" />
                Used on {formatDate(video.usedAt!)}
              </p>
              <button
                type="button"
                data-check={video.id}
                disabled={selecting}
                aria-label={`Move “${video.title}” back to Ready`}
                className="relative mt-auto flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-sunk text-[0.8125rem] font-semibold text-ink transition-colors duration-150 hover:bg-line disabled:opacity-50"
                onClick={() => !leaving && moveToReady(video.id)}
              >
                <Undo2 size={16} aria-hidden className="max-[400px]:hidden" /> Move back to Ready
              </button>
            </>
          )}
        </div>

        {selecting ? (
          <span aria-hidden className={`pointer-events-none absolute top-3 left-3 flex size-7 items-center justify-center rounded-lg border-2 ${selected ? 'border-accent bg-accent text-on-accent' : 'border-on-film bg-film/60'}`}>
            {selected && <Check size={18} strokeWidth={3} />}
          </span>
        ) : (
          <>
            <button
              type="button"
              aria-label={`Favorite “${video.title}”`}
              aria-pressed={video.favorite}
              className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-full"
              onClick={() => toggleFavorite(video.id)}
            >
              <span className={`flex size-8 items-center justify-center rounded-full bg-film/75 transition-colors duration-150 hover:bg-film ${video.favorite ? 'text-accent' : 'text-on-film'}`}>
                <Heart size={17} aria-hidden fill={video.favorite ? 'currentColor' : 'none'} />
              </span>
            </button>
            {!used && (
              <button
                type="button"
                data-check={video.id}
                aria-label={`Mark “${video.title}” as used`}
                title="Mark as used"
                aria-disabled={leaving}
                className="absolute right-2.5 bottom-[8.375rem] flex size-12 items-center justify-center rounded-full border-2 border-accent bg-surface text-accent transition-[background-color,color,transform] duration-150 hover:bg-accent hover:text-on-accent active:scale-95"
                onClick={() => !leaving && markUsed(video.id)}
              >
                {leaving && <span className="check-fill absolute -inset-0.5 rounded-full bg-used" />}
                <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="relative">
                  <path className="check-mark" d="M5 12.5 10 17.5 19 7.5" />
                </svg>
              </button>
            )}
          </>
        )}
      </article>
    </div>
  )
})

function Thumbnail({ video }: { video: VideoRecord }) {
  const { url, loaded } = useThumbnail(video)
  if (url) return <img src={url} alt="" draggable={false} decoding="async" className="size-full object-cover" />
  if (!loaded) return <div className="placeholder size-full" />
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 text-muted">
      <FileVideo size={32} strokeWidth={1.5} aria-hidden />
      <span className="text-xs">No preview</span>
    </div>
  )
}

function HoverPreview({ video }: { video: VideoRecord }) {
  const [file, setFile] = useState<Blob | null>(null)
  const [playing, setPlaying] = useState(false)
  const ref = useRef<HTMLVideoElement>(null)
  const url = useObjectUrl(file)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let current = true
    // A short wait, so sweeping the mouse across the grid doesn't load every video.
    const timer = setTimeout(() => {
      storage.getFile(video.id, video).then((f) => current && setFile(f), () => {})
    }, 180)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [video])
  if (!url) return null
  return (
    <video
      ref={ref}
      src={url}
      muted
      loop
      autoPlay
      playsInline
      disablePictureInPicture
      aria-hidden
      tabIndex={-1}
      onPlaying={() => setPlaying(true)}
      className={`absolute inset-0 size-full object-cover transition-opacity duration-150 ${playing ? '' : 'opacity-0'}`}
    />
  )
}

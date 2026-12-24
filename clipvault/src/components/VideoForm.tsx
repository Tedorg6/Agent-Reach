import { Heart, ImageIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { describeError } from '../lib/errors'
import { formatDuration } from '../lib/format'
import { PLATFORMS, PLATFORM_LABEL, type VideoDetails } from '../lib/types'
import { captureFrame } from '../lib/video'
import { GroupPicker } from './HashtagGroups'
import { HashtagInput } from './HashtagInput'
import { useObjectUrl } from './hooks'
import { PlatformIcon } from './PlatformIcon'
import { Button, Notice } from './ui'

function Field({ label, hint, id, count, children }: { label: string; hint?: string; id: string; count?: number; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-semibold">
          {label} {hint && <span className="text-sm font-normal text-muted">{hint}</span>}
        </label>
        {count !== undefined && (
          <span id={`${id}-count`} className="text-sm text-muted tabular-nums">
            {count.toLocaleString()} {count === 1 ? 'character' : 'characters'}
          </span>
        )}
      </div>
      {children}
    </div>
  )
}

/** Counts what a person would call characters, so an emoji counts once. */
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter() : null
const countCharacters = (text: string) => (segmenter ? [...segmenter.segment(text)].length : [...text].length)

export function DetailsFields({ details, onChange, titleError }: { details: VideoDetails; onChange: (change: Partial<VideoDetails>) => void; titleError?: string }) {
  const ids = useId()
  const area = (key: 'description' | 'caption' | 'notes', rows: string) => ({
    id: `${ids}-${key}`,
    className: `field grow-with-text ${rows}`,
    value: details[key],
    onChange: (e: { target: { value: string } }) => onChange({ [key]: e.target.value }),
  })
  return (
    <div className="space-y-8">
      <Field label="Title" hint="Required" id={`${ids}-title`} count={countCharacters(details.title)}>
        <input
          id={`${ids}-title`}
          data-title-input
          className="field"
          value={details.title}
          placeholder="Give this video a name"
          autoComplete="off"
          required
          aria-invalid={!!titleError}
          aria-describedby={titleError ? `${ids}-title-error` : `${ids}-title-count`}
          onChange={(e) => onChange({ title: e.target.value })}
        />
        {titleError && <p id={`${ids}-title-error`} role="alert" className="mt-2 text-sm font-medium">{titleError}</p>}
      </Field>
      <Field label="Caption" id={`${ids}-caption`} count={countCharacters(details.caption)}>
        <textarea {...area('caption', 'min-h-28')} placeholder="What you'll write with the post" />
      </Field>
      <Field label="Hashtags" id={`${ids}-tags`}>
        <HashtagInput id={`${ids}-tags`} tags={details.hashtags} onChange={(hashtags) => onChange({ hashtags })} />
        <GroupPicker tags={details.hashtags} onChange={(hashtags) => onChange({ hashtags })} />
      </Field>
      <Field label="Description" id={`${ids}-description`} count={countCharacters(details.description)}>
        <textarea {...area('description', 'min-h-28')} placeholder="A longer description, for example for YouTube" />
      </Field>
      <fieldset>
        <legend className="mb-2 font-semibold">Platforms</legend>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((p) => {
            const on = details.platforms.includes(p)
            return (
              <Toggle key={p} on={on} onClick={() => onChange({ platforms: PLATFORMS.filter((x) => (x === p ? !on : details.platforms.includes(x))) })}>
                <PlatformIcon platform={p} size={18} /> {PLATFORM_LABEL[p]}
              </Toggle>
            )
          })}
        </div>
      </fieldset>
      <Field label="Private notes" hint="Optional" id={`${ids}-notes`}>
        <textarea {...area('notes', 'min-h-20')} placeholder="Only for you" />
      </Field>
      <Toggle on={details.favorite} onClick={() => onChange({ favorite: !details.favorite })}>
        <Heart size={18} aria-hidden fill={details.favorite ? 'currentColor' : 'none'} /> Favorite
      </Toggle>
    </div>
  )
}

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-[0.9375rem] font-semibold transition-colors duration-150 ${on ? 'border-accent bg-accent text-on-accent' : 'border-edge hover:bg-sunk'}`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Plays the video and lets any frame be chosen as the thumbnail. */
export function PreviewWithFramePicker({ file, thumb, playable, onThumb }: { file: Blob | null; thumb: Blob | null; playable: boolean; onThumb: (thumb: Blob) => void }) {
  const url = useObjectUrl(file)
  const thumbUrl = useObjectUrl(thumb)
  const video = useRef<HTMLVideoElement>(null)
  const [picking, setPicking] = useState(false)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [seeking, setSeeking] = useState(false)
  const [error, setError] = useState('')
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    setPicking(false)
    setBroken(false)
    setTime(0)
  }, [file])

  if (!playable || broken)
    return (
      <Notice>
        This browser can't play this type of video, so there's no preview. You can still store it, add its details and download it later.
        For a preview here, convert it to MP4 (H.264) first.
      </Notice>
    )

  return (
    <div>
      <div className="flex aspect-4/5 max-h-[60vh] w-full items-center justify-center overflow-hidden rounded-2xl bg-film">
        {url && (
          <video
            ref={video}
            src={url}
            controls={!picking}
            playsInline
            preload="auto"
            poster={picking ? undefined : thumbUrl}
            aria-label="Video preview"
            className="size-full object-contain"
            onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
            onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
            onSeeked={() => setSeeking(false)}
            onError={() => setBroken(true)}
          />
        )}
      </div>
      <div className="mt-4 flex items-center gap-4">
        {thumbUrl ? (
          <img src={thumbUrl} alt="Current thumbnail" className="aspect-4/5 w-16 rounded-lg object-cover" />
        ) : (
          <div className="placeholder aspect-4/5 w-16 rounded-lg" />
        )}
        <div className="min-w-0 flex-1">
          {picking ? (
            <>
              <label className="block text-sm font-medium">
                <span className="flex justify-between">Choose a frame <span className="text-muted tabular-nums">{formatDuration(time)} / {formatDuration(duration)}</span></span>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={Math.max(0.03, duration / 1000)}
                  value={time}
                  aria-valuetext={formatDuration(time)}
                  className="h-11 w-full accent-accent"
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    setTime(next)
                    if (video.current) {
                      setSeeking(true)
                      video.current.currentTime = Math.min(next, Math.max(0, duration - 0.05))
                    }
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="solid"
                  disabled={seeking}
                  onClick={async () => {
                    try {
                      onThumb(await captureFrame(video.current!))
                      setPicking(false)
                      setError('')
                    } catch (e) {
                      setError(describeError(e))
                    }
                  }}
                >
                  Use this frame
                </Button>
                <Button variant="ghost" onClick={() => setPicking(false)}>Cancel</Button>
              </div>
            </>
          ) : (
            <Button
              icon={ImageIcon}
              disabled={!url || !duration}
              onClick={() => {
                const el = video.current!
                el.pause()
                setTime(el.currentTime)
                // Moves off the poster image so the frame itself is showing.
                setSeeking(true)
                el.currentTime = el.currentTime || 0.01
                setPicking(true)
              }}
            >
              Change thumbnail
            </Button>
          )}
        </div>
      </div>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
    </div>
  )
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { VideoRecord } from '../lib/types'

export interface GridSection {
  key: string
  title?: string
  items: VideoRecord[]
}

interface Cell {
  key: string
  x: number
  y: number
  w: number
  h: number
  video?: VideoRecord
  position?: number
  section?: GridSection
}

const HEADER = 64
const OVERSCAN = 700

const columnsFor = (width: number) => (width < 600 ? 2 : width < 820 ? 3 : width < 1060 ? 4 : 5)
export const gapFor = (width: number) => (width < 600 ? 12 : 24)

/**
 * Only the cards near the screen exist in the page, so thousands of videos stay fast.
 * Each card is placed by transform, which is also how the others glide in to close a gap.
 */
export function VideoGrid({ sections, bodyRem, arrangement, label, children }: {
  sections: GridSection[]
  bodyRem: number
  /** Changes when the order or filters change. Those jump into place; removals glide. */
  arrangement: string
  label: string
  children: (video: VideoRecord) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [range, setRange] = useState({ top: -OVERSCAN, bottom: 2000 })

  useLayoutEffect(() => {
    const element = ref.current!
    const measure = () => setWidth(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const top = ref.current ? -ref.current.getBoundingClientRect().top : 0
      // Rounded, so scrolling only re-renders every so often.
      const from = Math.floor((top - OVERSCAN) / 300) * 300
      const to = Math.ceil((top + innerHeight + OVERSCAN) / 300) * 300
      setRange((r) => (r.top === from && r.bottom === to ? r : { top: from, bottom: to }))
    }
    const schedule = () => void (frame ||= requestAnimationFrame(update))
    update()
    addEventListener('scroll', schedule, { passive: true })
    addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('scroll', schedule)
      removeEventListener('resize', schedule)
    }
  }, [])

  const { cells, height, count } = useMemo(() => {
    const cells: Cell[] = []
    if (!width) return { cells, height: 0, count: 0 }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const columns = columnsFor(width)
    const gap = gapFor(width)
    const w = (width - gap * (columns - 1)) / columns
    const h = w * 1.25 + bodyRem * rem
    let y = 0
    let position = 0
    for (const section of sections) {
      if (section.title) {
        cells.push({ key: `month-${section.key}`, x: 0, y, w: width, h: HEADER, section })
        y += HEADER
      }
      section.items.forEach((video, i) =>
        cells.push({ key: video.id, x: (i % columns) * (w + gap), y: y + Math.floor(i / columns) * (h + gap), w, h, video, position: ++position }),
      )
      y += Math.ceil(section.items.length / columns) * (h + gap)
    }
    return { cells, height: Math.max(0, y - gap), count: position }
  }, [sections, width, bodyRem])

  const previous = useRef({ width, arrangement })
  const glide = previous.current.width === width && previous.current.arrangement === arrangement
  useLayoutEffect(() => {
    previous.current = { width, arrangement }
  })

  return (
    <div ref={ref} role="list" aria-label={label} className="relative" style={{ height }}>
      {cells.map(
        (c) =>
          c.y + c.h > range.top &&
          c.y < range.bottom && (
            <div
              key={c.key}
              role="listitem"
              aria-setsize={c.video ? count : undefined}
              aria-posinset={c.position}
              className={`absolute top-0 left-0 ${glide ? 'transition-transform duration-[220ms] ease-out' : ''}`}
              style={{ width: c.w, height: c.h, transform: `translate(${c.x}px, ${c.y}px)` }}
            >
              {c.video ? (
                children(c.video)
              ) : (
                <h2 className="flex h-full items-center gap-2 text-xl font-bold">
                  {c.section!.title}
                  <span className="font-sans text-sm font-medium text-muted tabular-nums">{c.section!.items.length}</span>
                </h2>
              )}
            </div>
          ),
      )}
    </div>
  )
}

export function GridPlaceholder() {
  return (
    <div role="status" aria-label="Loading your videos" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl bg-surface">
          <div className="placeholder aspect-4/5" />
          <div className="space-y-3 p-3 pb-10">
            <div className="placeholder h-4 w-3/4 rounded" />
            <div className="placeholder h-3 w-1/2 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

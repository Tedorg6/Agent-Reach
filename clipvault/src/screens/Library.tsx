import { ArrowUpDown, CheckCheck, CircleCheck, ListChecks, Plus, Search, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PlatformIcon } from '../components/PlatformIcon'
import { CARD_BODY, VideoCard } from '../components/VideoCard'
import { GridPlaceholder, VideoGrid, type GridSection } from '../components/VideoGrid'
import { Toggle } from '../components/VideoForm'
import { Button, Confirm, Dialog, EmptyState, IconButton } from '../components/ui'
import { filterCount, filterVideos, isNarrowed, sortVideos, type SortKey, type ViewState } from '../lib/filter'
import { formatMonth, monthKey, plural } from '../lib/format'
import { countTags } from '../lib/hashtags'
import { ORIENTATIONS, ORIENTATION_LABEL, PLATFORMS, PLATFORM_LABEL, type Status, type VideoRecord } from '../lib/types'
import { drafts } from '../state/drafts'
import { clearFilters, deleteVideos, library, moveVideos, setView } from '../state/library'
import { navigate } from '../state/router'

const SORTS: { key: SortKey; label: string; usedOnly?: boolean }[] = [
  { key: 'used-newest', label: 'Last used first', usedOnly: true },
  { key: 'used-oldest', label: 'First used first', usedOnly: true },
  { key: 'newest', label: 'Newest added' },
  { key: 'oldest', label: 'Oldest added' },
  { key: 'title', label: 'Title A–Z' },
  { key: 'shortest', label: 'Shortest' },
  { key: 'longest', label: 'Longest' },
]

const scrollPositions: Record<Status, number> = { ready: 0, used: 0 }

/** The Used screen keeps its months. Any other sort applies inside each month. */
function groupByMonth(sorted: VideoRecord[], sort: SortKey): GridSection[] {
  const months = new Map<string, GridSection>()
  for (const v of sorted) {
    const key = monthKey(v.usedAt!)
    const month = months.get(key)
    if (month) month.items.push(v)
    else months.set(key, { key, title: formatMonth(v.usedAt!), items: [v] })
  }
  const direction = sort === 'used-oldest' ? 1 : -1
  return [...months.values()].sort((a, b) => (a.key < b.key ? -direction : direction))
}

export function Library({ status }: { status: Status }) {
  const phase = library.use((s) => s.phase)
  const videos = library.use((s) => s.videos)
  const leaving = library.use((s) => s.leaving)
  const view = library.use((s) => s.views[status])
  const draftCount = drafts.use((s) => s.list.length)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [filtering, setFiltering] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  // Includes cards that are still sliding away, drawn as they were before moving.
  const inTab = useMemo(
    () => videos.map((v) => leaving.get(v.id) ?? v).filter((v) => v.status === status),
    [videos, leaving, status],
  )
  const deferredView = useDeferredValue(view)
  const { shown, sections } = useMemo(() => {
    const shown = sortVideos(filterVideos(inTab, deferredView), deferredView.sort)
    const sections: GridSection[] = status === 'used' ? groupByMonth(shown, deferredView.sort) : [{ key: 'all', items: shown }]
    return { shown: sections.flatMap((s) => s.items), sections }
  }, [inTab, deferredView, status])

  const total = videos.filter((v) => v.status === status).length
  const narrowed = isNarrowed(view)

  useLayoutEffect(() => {
    if (phase !== 'ready') return
    scrollTo(0, scrollPositions[status])
    const save = () => (scrollPositions[status] = scrollY)
    addEventListener('scroll', save, { passive: true })
    return () => removeEventListener('scroll', save)
  }, [status, phase])

  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select')
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape' && !typing) stopSelecting()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // When a card leaves while focused, focus moves to its neighbour instead of being lost.
  const focusNext = useRef<string | null>(null)
  useEffect(() => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.check
    if (focused && leaving.has(focused)) {
      const at = shown.findIndex((v) => v.id === focused)
      const stays = (v: VideoRecord) => !leaving.has(v.id)
      focusNext.current = (shown.slice(at + 1).find(stays) ?? shown.slice(0, Math.max(0, at)).findLast(stays))?.id ?? null
    } else if (focusNext.current && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(`[data-check="${focusNext.current}"]`)?.focus({ preventScroll: true })
      focusNext.current = null
    }
  }, [leaving, shown])

  const open = useCallback((id: string) => navigate(status, id), [status])
  const toggle = useCallback((id: string) => {
    setSelected((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  // Only act on what is visible, never on something a filter has since hidden.
  const chosen = shown.filter((v) => selected.has(v.id)).map((v) => v.id)
  const allChosen = shown.length > 0 && chosen.length === shown.length
  const heading = status === 'ready' ? 'Ready' : 'Used'

  if (phase === 'ready' && videos.length === 0)
    return (
      <EmptyState
        title="Your next post starts here"
        body="Keep every video you plan to share in one place, with its caption and hashtags ready to go. Check each one off as you post it."
        picture={<EmptyFrames />}
      >
        <Button variant="primary" icon={Plus} className="min-h-14 px-8 text-lg" onClick={() => navigate('add')}>
          {draftCount ? 'Continue adding videos' : 'Add your first video'}
        </Button>
      </EmptyState>
    )

  return (
    <div className={selecting ? 'pb-24' : ''}>
      <div className="sticky top-0 z-30 -mx-4 bg-bg px-4 pt-2 pb-3 sm:-mx-8 sm:px-8 lg:pt-6 lg:pb-4">
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <div className="relative w-full lg:flex-1">
            <Search size={20} aria-hidden className="pointer-events-none absolute top-3 left-4 text-muted" />
            <input
              ref={searchRef}
              type="search"
              aria-label={`Search ${heading} videos`}
              placeholder="Search titles, captions, hashtags, notes"
              className="field h-11 border-line py-0 pr-11 pl-12 text-ellipsis [&::-webkit-search-cancel-button]:hidden"
              value={view.search}
              onChange={(e) => setView(status, { search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                e.preventDefault()
                if (view.search) setView(status, { search: '' })
                else e.currentTarget.blur()
              }}
            />
            {view.search && (
              <IconButton icon={X} label="Clear search" className="absolute top-0 right-0" onClick={() => { setView(status, { search: '' }); searchRef.current?.focus() }} />
            )}
          </div>
          <Button icon={SlidersHorizontal} className="border-line bg-surface max-sm:flex-1 max-sm:px-2" onClick={() => setFiltering(true)}>
            Filter{filterCount(view) > 0 && <span className="rounded-md bg-accent px-1.5 text-sm text-on-accent tabular-nums">{filterCount(view)}</span>}
          </Button>
          <label className="relative inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-[0.9375rem] font-semibold transition-colors hover:bg-sunk focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink max-sm:flex-1 max-sm:justify-center max-sm:px-2">
            <ArrowUpDown size={18} aria-hidden className="shrink-0" />
            <span className="max-sm:hidden">{SORTS.find((s) => s.key === view.sort)!.label}</span>
            <span className="sm:hidden">Sort</span>
            <select aria-label="Sort by" className="absolute -inset-px cursor-pointer bg-surface text-base opacity-0" value={view.sort} onChange={(e) => setView(status, { sort: e.target.value as SortKey })}>
              {SORTS.filter((s) => status === 'used' || !s.usedOnly).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          <Button
            icon={selecting ? X : ListChecks}
            className="border-line bg-surface max-sm:flex-1 max-sm:px-2"
            disabled={!selecting && shown.length === 0}
            onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
          >
            {selecting ? 'Cancel' : 'Select'}
          </Button>
        </div>
        <FilterChips view={view} status={status} />
      </div>

      {draftCount > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface p-4 shadow-card dark:ring-1 dark:ring-line">
          <p className="font-medium">{plural(draftCount, 'video')} waiting to be finished</p>
          <Button onClick={() => navigate('add')}>Continue adding</Button>
        </div>
      )}

      <div className="mb-4 flex items-baseline gap-3 lg:mb-6">
        <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">{heading}</h1>
        <p role="status" className="text-sm text-muted tabular-nums">
          {phase === 'ready' && narrowed && `${shown.filter((v) => !leaving.has(v.id)).length} of ${plural(total, 'video')}`}
        </p>
      </div>

      {phase !== 'ready' ? (
        <GridPlaceholder />
      ) : shown.length ? (
        <VideoGrid sections={sections} bodyRem={CARD_BODY[status]} arrangement={JSON.stringify([status, deferredView])} label={`${heading} videos`}>
          {(v) => <VideoCard video={v} leaving={leaving.has(v.id)} selecting={selecting} selected={selected.has(v.id)} onOpen={open} onSelect={toggle} />}
        </VideoGrid>
      ) : total && narrowed ? (
        <EmptyState title="No videos match" body="Try a different word, or clear the search and filters to see everything.">
          <Button variant="solid" onClick={() => clearFilters(status)}>Clear search and filters</Button>
        </EmptyState>
      ) : status === 'ready' ? (
        <EmptyState title="You've used everything. Time to add more.">
          <Button variant="primary" icon={Plus} onClick={() => navigate('add')}>Add video</Button>
        </EmptyState>
      ) : (
        <EmptyState title="Nothing used yet" body="When you check off a video in Ready, it moves here with the date you used it.">
          <Button onClick={() => navigate('ready')}>Go to Ready</Button>
        </EmptyState>
      )}

      {selecting && (
        <div role="toolbar" aria-label="Selected videos" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:w-[40rem] lg:-translate-x-1/2 lg:rounded-2xl lg:border lg:shadow-float">
          <div className="flex items-center gap-2 p-3">
            <p role="status" className="min-w-0 flex-1 truncate pl-1 text-sm font-semibold tabular-nums sm:text-base">{chosen.length} selected</p>
            <Button variant="ghost" icon={CheckCheck} className="max-sm:px-3 max-sm:[&>svg]:hidden" onClick={() => setSelected(new Set(allChosen ? [] : shown.map((v) => v.id)))}>
              {allChosen ? 'None' : 'All'}
            </Button>
            <IconButton icon={Trash2} label="Delete selected" disabled={!chosen.length} className="disabled:opacity-50" onClick={() => setDeleting(true)} />
            <Button
              variant="primary"
              icon={status === 'ready' ? CircleCheck : Undo2}
              className="max-sm:px-3"
              disabled={!chosen.length}
              onClick={() => {
                const ids = chosen
                stopSelecting()
                void moveVideos(ids, status === 'ready' ? 'used' : 'ready')
              }}
            >
              {status === 'ready' ? 'Mark as used' : 'Move back'}
            </Button>
          </div>
        </div>
      )}

      {filtering && <FilterDialog status={status} view={view} videos={inTab} count={shown.length} onClose={() => setFiltering(false)} />}
      {deleting && (
        <Confirm
          title={`Delete ${plural(chosen.length, 'video')}?`}
          body="The video files and all their details will be permanently removed from this device. This can't be undone."
          onClose={() => setDeleting(false)}
          actions={[
            { label: `Delete ${plural(chosen.length, 'video')}`, variant: 'primary', run: () => void deleteVideos(chosen).then((ok) => ok && stopSelecting()) },
            { label: 'Cancel', run: () => {} },
          ]}
        />
      )}
    </div>
  )
}

function FilterChips({ view, status }: { view: ViewState; status: Status }) {
  const without = <T,>(list: T[], item: T) => list.filter((x) => x !== item)
  const chips = [
    ...(view.favorites ? [{ label: 'Favorites', remove: { favorites: false } }] : []),
    ...view.platforms.map((p) => ({ label: PLATFORM_LABEL[p], remove: { platforms: without(view.platforms, p) } })),
    ...view.orientations.map((o) => ({ label: ORIENTATION_LABEL[o], remove: { orientations: without(view.orientations, o) } })),
    ...view.hashtags.map((t) => ({ label: t, remove: { hashtags: without(view.hashtags, t) } })),
  ]
  if (!chips.length) return null
  return (
    <div className="mt-2 flex max-h-28 flex-wrap items-center gap-2 overflow-y-auto" role="group" aria-label="Active filters">
      {chips.map((c) => (
        <button key={c.label} type="button" aria-label={`Remove filter ${c.label}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sunk px-3 text-sm font-semibold hover:bg-line lg:min-h-9" onClick={() => setView(status, c.remove)}>
          {c.label} <X size={16} aria-hidden className="text-muted" />
        </button>
      ))}
      <button type="button" className="min-h-11 rounded-xl px-3 text-sm font-semibold underline underline-offset-4 hover:bg-sunk lg:min-h-9" onClick={() => clearFilters(status)}>
        Clear all
      </button>
    </div>
  )
}

function FilterDialog({ status, view, videos, count, onClose }: { status: Status; view: ViewState; videos: VideoRecord[]; count: number; onClose: () => void }) {
  const [find, setFind] = useState('')
  const tags = useMemo(() => countTags([view.hashtags, ...videos.map((v) => v.hashtags)]), [videos, view.hashtags])
  const matching = tags.filter((t) => t.toLowerCase().includes(find.trim().toLowerCase()))
  const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])
  const heading = 'mb-2 font-sans font-semibold'
  return (
    <Dialog label="Filter videos" onClose={onClose}>
      {(close) => (
        <>
          <div className="flex items-center justify-between py-2 pr-2 pl-6">
            <h2 className="text-xl font-bold">Filter</h2>
            <IconButton icon={X} label="Close" onClick={close} />
          </div>
          <div className="flex-1 space-y-6 overflow-y-auto px-6 pt-1 pb-6">
            <Toggle on={view.favorites} onClick={() => setView(status, { favorites: !view.favorites })}>Favorites only</Toggle>
            <section>
              <h3 className={heading}>Platform</h3>
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((p) => (
                  <Toggle key={p} on={view.platforms.includes(p)} onClick={() => setView(status, { platforms: flip(view.platforms, p) })}>
                    <PlatformIcon platform={p} size={18} /> {PLATFORM_LABEL[p]}
                  </Toggle>
                ))}
              </div>
            </section>
            <section>
              <h3 className={heading}>Shape</h3>
              <div className="flex flex-wrap gap-2">
                {ORIENTATIONS.map((o) => (
                  <Toggle key={o} on={view.orientations.includes(o)} onClick={() => setView(status, { orientations: flip(view.orientations, o) })}>{ORIENTATION_LABEL[o]}</Toggle>
                ))}
              </div>
            </section>
            {tags.length > 0 && (
              <section>
                <h3 className={heading}>Hashtag</h3>
                {tags.length > 12 && <input type="search" aria-label="Find a hashtag" placeholder="Find a hashtag" className="field mb-3" value={find} onChange={(e) => setFind(e.target.value)} />}
                <div className="flex flex-wrap gap-2">
                  {matching.slice(0, 40).map((t) => (
                    <Toggle key={t} on={view.hashtags.includes(t)} onClick={() => setView(status, { hashtags: flip(view.hashtags, t) })}>{t}</Toggle>
                  ))}
                </div>
                {matching.length > 40 && <p className="mt-3 text-sm text-muted">Showing the 40 most used. Search to find others.</p>}
                {!matching.length && <p className="text-sm text-muted">No hashtags match “{find}”.</p>}
              </section>
            )}
          </div>
          <div className="safe-bottom border-t border-line">
            <div className="flex gap-2 p-4">
              <Button onClick={() => clearFilters(status)} disabled={!isNarrowed(view)}>Clear all</Button>
              <Button variant="primary" className="flex-1" onClick={close}>Show {plural(count, 'video')}</Button>
            </div>
          </div>
        </>
      )}
    </Dialog>
  )
}

/** Three empty 4:5 frames, the last one checked off. */
function EmptyFrames() {
  return (
    <div aria-hidden className="mb-8 flex items-end gap-3">
      <div className="aspect-4/5 w-16 rounded-xl bg-sunk" />
      <div className="aspect-4/5 w-24 rounded-2xl border border-line bg-surface shadow-card" />
      <div className="relative aspect-4/5 w-16 rounded-xl bg-sunk">
        <CircleCheck size={32} className="absolute -right-2 -bottom-2 rounded-full bg-bg text-accent" />
      </div>
    </div>
  )
}


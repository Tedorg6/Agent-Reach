import { CircleCheck, Clapperboard, Plus, Settings as SettingsIcon, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Toasts } from './components/Toasts'
import { useMedia } from './components/hooks'
import { Button, EmptyState } from './components/ui'
import type { Status } from './lib/types'
import { AddVideos } from './screens/AddVideos'
import { Details } from './screens/Details'
import { EditVideo } from './screens/EditVideo'
import { Library } from './screens/Library'
import { Settings } from './screens/Settings'
import { addFiles } from './state/drafts'
import { library, loadLibrary } from './state/library'
import { goBack, navigate, useRoute } from './state/router'

const TABS: { page: Status; label: string; icon: LucideIcon }[] = [
  { page: 'ready', label: 'Ready', icon: Clapperboard },
  { page: 'used', label: 'Used', icon: CircleCheck },
]

export function App() {
  const route = useRoute()
  const wide = useMedia('(min-width: 64rem)')
  const phase = library.use((s) => s.phase)
  const videos = library.use((s) => s.videos)
  const counts = { ready: videos.filter((v) => v.status === 'ready').length, used: videos.filter((v) => v.status === 'used').length }
  const video = route.id ? videos.find((v) => v.id === route.id) : undefined
  const editorOpen = route.page === 'add' || route.page === 'edit'

  // A link to a video that no longer exists.
  useEffect(() => {
    if (phase === 'ready' && route.id && !video) navigate(route.page === 'used' ? 'used' : 'ready', null, { replace: true })
  }, [phase, route, video])

  let screen
  if (phase === 'error')
    screen = (
      <EmptyState title="ClipVault can't open its storage" body="Your browser is blocking storage on this device. This often happens in private or incognito windows. Open ClipVault in a normal window, or allow site data in your browser's settings.">
        <Button variant="primary" onClick={() => void loadLibrary()}>Try again</Button>
      </EmptyState>
    )
  else if (route.page === 'add') screen = <AddVideos />
  else if (route.page === 'settings') screen = <Settings />
  else if (route.page === 'edit') screen = video && <EditVideo key={video.id} video={video} />
  else
    screen = (
      <>
        <Library key={route.page} status={route.page} />
        {video && <Details key={video.id} video={video} onClose={() => goBack(route.page)} />}
      </>
    )

  return (
    <div className="lg:pl-52">
      {wide ? <Sidebar page={route.page} counts={counts} /> : !editorOpen && <PhoneBars page={route.page} counts={counts} />}
      <main className={`mx-auto max-w-[96rem] px-4 sm:px-8 ${editorOpen ? 'safe-top' : 'pb-32 lg:pb-16'}`}>{screen}</main>
      <DropTarget />
      <Toasts />
    </div>
  )
}

type Bars = { page: string; counts: Record<Status, number> }

function Wordmark() {
  return (
    <span className="flex items-center gap-2 font-display text-xl font-extrabold tracking-tight">
      <svg aria-hidden width="24" height="24" viewBox="0 0 24 24">
        <rect x="3" y="1.5" width="16.8" height="21" rx="4.5" fill="currentColor" />
        <path d="m7.4 12.4 3 3 5.4-6.4" fill="none" stroke="#ff6b4a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      ClipVault
    </span>
  )
}

function Sidebar({ page, counts }: Bars) {
  const item = (current: boolean) =>
    `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 font-semibold transition-colors duration-150 ${current ? 'bg-sunk text-ink' : 'text-muted hover:bg-sunk hover:text-ink'}`
  return (
    <nav aria-label="Main" className="fixed inset-y-0 left-0 z-30 flex w-52 flex-col gap-1 border-r border-line px-4 py-6">
      <div className="mb-6 px-3"><Wordmark /></div>
      <Button variant="primary" icon={Plus} className="mb-4 w-full" onClick={() => navigate('add')}>Add video</Button>
      {TABS.map(({ page: p, label, icon: Icon }) => (
        <button key={p} type="button" aria-current={page === p ? 'page' : undefined} className={item(page === p)} onClick={() => navigate(p)}>
          <Icon size={20} aria-hidden className={page === p ? 'text-accent' : ''} /> {label}
          <span data-count={p} className="ml-auto text-sm tabular-nums">{counts[p]}</span>
        </button>
      ))}
      <button type="button" aria-current={page === 'settings' ? 'page' : undefined} className={`mt-auto ${item(page === 'settings')}`} onClick={() => navigate('settings')}>
        <SettingsIcon size={20} aria-hidden className={page === 'settings' ? 'text-accent' : ''} /> Settings
      </button>
    </nav>
  )
}

function PhoneBars({ page, counts }: Bars) {
  const tab = ({ page: p, label, icon: Icon }: (typeof TABS)[number]) => (
    <button type="button" aria-current={page === p ? 'page' : undefined} className={`flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[0.8125rem] font-semibold ${page === p ? 'text-ink' : 'text-muted'}`} onClick={() => navigate(p)}>
      <Icon size={22} aria-hidden className={page === p ? 'text-accent' : ''} />
      <span>{label} <span data-count={p} className="tabular-nums">{counts[p]}</span></span>
    </button>
  )
  return (
    <>
      {page !== 'settings' && (
        <header className="safe-top">
          <div className="flex h-14 items-center justify-between pr-2 pl-4 sm:px-8">
            <Wordmark />
            <button type="button" aria-label="Settings" className="flex size-11 items-center justify-center rounded-xl hover:bg-sunk" onClick={() => navigate('settings')}>
              <SettingsIcon size={22} aria-hidden />
            </button>
          </div>
        </header>
      )}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface">
        <div className="mx-auto flex max-w-md items-center">
          {tab(TABS[0])}
          <button type="button" className="flex h-16 flex-1 items-center justify-center" aria-label="Add video" onClick={() => navigate('add')}>
            <span className="flex h-11 w-16 items-center justify-center rounded-2xl bg-accent text-on-accent"><Plus size={26} strokeWidth={2.5} aria-hidden /></span>
          </button>
          {tab(TABS[1])}
        </div>
      </nav>
    </>
  )
}

/** Videos can be dropped anywhere in the window, on any screen except while editing. */
function DropTarget() {
  const route = useRoute()
  const [over, setOver] = useState(false)
  const blocked = route.page === 'edit' || route.page === 'settings'
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (hasFiles(e) && ++depth && !blocked) setOver(true)
    }
    const leave = (e: DragEvent) => {
      if (hasFiles(e) && --depth <= 0) setOver(((depth = 0), false))
    }
    const move = (e: DragEvent) => hasFiles(e) && e.preventDefault()
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      // Without this the browser would leave ClipVault and open the file.
      e.preventDefault()
      depth = 0
      setOver(false)
      if (blocked) return
      const files = [...e.dataTransfer!.files]
      if (!files.length) return
      addFiles(files)
      navigate('add')
    }
    addEventListener('dragenter', enter)
    addEventListener('dragleave', leave)
    addEventListener('dragover', move)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragleave', leave)
      removeEventListener('dragover', move)
      removeEventListener('drop', drop)
    }
  }, [blocked])
  if (!over) return null
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 bg-bg/90 p-6">
      <div className="flex size-full items-center justify-center rounded-3xl border-3 border-dashed border-accent">
        <p className="font-display text-3xl font-bold">Drop to add</p>
      </div>
    </div>
  )
}

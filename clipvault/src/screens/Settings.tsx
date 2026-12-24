import { ArrowLeft, Download, Monitor, Moon, ShieldCheck, Sun, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GroupManager } from '../components/HashtagGroups'
import { Button, Confirm, IconButton, Notice, ProgressBar } from '../components/ui'
import { createBackup, openBackup, restoreBackup, type Backup, type RestoreResult } from '../lib/backup'
import { isIOS, saveFile } from '../lib/browser'
import { describeError, isAbort } from '../lib/errors'
import { fileDate, formatBytes, formatDate, plural } from '../lib/format'
import type { ThemeSetting } from '../lib/types'
import { canInstall, install } from '../state/install'
import { library, loadLibrary, setLastBackup, setTheme } from '../state/library'
import { goBack, setGuard } from '../state/router'
import { storage } from '../storage'

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-6 shadow-card dark:ring-1 dark:ring-line">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      {children}
    </section>
  )
}

const THEMES: { key: ThemeSetting; label: string; icon: typeof Sun }[] = [
  { key: 'light', label: 'Light', icon: Sun },
  { key: 'dark', label: 'Dark', icon: Moon },
  { key: 'system', label: 'Match device', icon: Monitor },
]

export function Settings() {
  const theme = library.use((s) => s.theme)
  useEffect(() => void scrollTo(0, 0), [])
  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-2 lg:pt-6">
      <header className="flex items-center gap-2">
        <IconButton icon={ArrowLeft} label="Back" className="-ml-3 lg:hidden" onClick={() => goBack('ready')} />
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Settings</h1>
      </header>
      <Card title="Appearance">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
          {THEMES.map(({ key, label, icon: Icon }) => (
            <label key={key} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-center text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ink ${theme === key ? 'bg-accent text-on-accent' : 'text-ink'}`}>
              <input type="radio" name="theme" className="sr-only" checked={theme === key} onChange={() => void setTheme(key)} />
              <Icon size={18} aria-hidden className="max-sm:hidden" /> {label}
            </label>
          ))}
        </div>
      </Card>
      <BackupCard />
      <StorageCard />
      <Card title="Hashtag groups">
        <p className="mb-4 leading-6 text-muted">Save sets of hashtags you use together, then add a whole set to a video with one tap.</p>
        <GroupManager />
      </Card>
      <InstallCard />
    </div>
  )
}

function StorageCard() {
  const videos = library.use((s) => s.videos)
  const [usage, setUsage] = useState<{ used: number; available: number } | null | undefined>()
  const [persistent, setPersistent] = useState<boolean>()
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    storage.usage().then(setUsage, () => setUsage(null))
    storage.isPersistent().then(setPersistent, () => setPersistent(false))
  }, [videos])
  const videoBytes = videos.reduce((n, v) => n + v.size, 0)
  return (
    <Card title="Storage">
      {usage ? (
        <>
          <ProgressBar label="Storage used" value={Math.max(usage.used > 0 ? 0.005 : 0, usage.used / (usage.used + usage.available))} />
          <dl className="mt-3 flex justify-between gap-4 tabular-nums">
            <div><dt className="text-sm text-muted">Used by ClipVault</dt><dd className="text-lg font-semibold">{formatBytes(Math.max(usage.used, videoBytes))}</dd></div>
            <div className="text-right"><dt className="text-sm text-muted">Available</dt><dd className="text-lg font-semibold">About {formatBytes(usage.available)}</dd></div>
          </dl>
        </>
      ) : (
        <p className="leading-6 text-muted">
          {usage === undefined ? 'Checking storage…' : `Your videos take up ${formatBytes(videoBytes)}. This browser doesn't say how much space is left.`}
        </p>
      )}
      <div className="mt-4 border-t border-line pt-4">
        {persistent ? (
          <p className="flex items-start gap-2 leading-6"><ShieldCheck size={20} aria-hidden className="mt-0.5 shrink-0" /> Protected. The browser won't clear your videos to free up space.</p>
        ) : persistent === false ? (
          <>
            <p className="leading-6 text-muted">The browser could clear your videos if this device runs very low on space. {refused && 'It declined protection for now. Installing ClipVault to your home screen usually turns it on.'}</p>
            <Button className="mt-3" icon={ShieldCheck} onClick={async () => {
              const ok = await storage.requestPersistence().catch(() => false)
              setPersistent(ok)
              setRefused(!ok)
            }}>Protect my videos</Button>
          </>
        ) : null}
      </div>
    </Card>
  )
}

type Job =
  | { kind: 'idle' }
  | { kind: 'working'; label: string; progress: number }
  | { kind: 'exported'; blob: Blob; name: string; count: number; missing: string[] }
  | { kind: 'imported'; result: RestoreResult }
  | { kind: 'error'; message: string }

function BackupCard() {
  const count = library.use((s) => s.videos.length)
  const videos = library.use((s) => s.videos)
  const lastBackupAt = library.use((s) => s.lastBackupAt)
  const [job, setJob] = useState<Job>({ kind: 'idle' })
  const [backup, setBackup] = useState<Backup | null>(null)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const working = job.kind === 'working'

  // Leaving the page would stop a backup or restore part way through.
  useEffect(() => {
    if (!working) return
    setGuard((proceed) => setLeaving(() => proceed))
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => {
      setGuard(null)
      setLeaving(null)
      removeEventListener('beforeunload', warn)
    }
  }, [working])

  const report = (label: string) => {
    let last = -1
    return (fraction: number) => {
      const percent = Math.floor(fraction * 100)
      if (percent !== last) setJob({ kind: 'working', label, progress: (last = percent) / 100 })
    }
  }

  const exportAll = async () => {
    const label = 'Preparing your backup'
    abort.current = new AbortController()
    setJob({ kind: 'working', label, progress: 0 })
    try {
      const { blob, count, missing } = await createBackup(storage, { signal: abort.current.signal, onProgress: report(label) })
      const name = `clipvault-backup-${fileDate(Date.now())}.clipvault`
      setJob({ kind: 'exported', blob, name, count, missing })
      // iPhones only open the share sheet from a tap, so there the button below does it.
      if (!isIOS()) await saveFile(blob, name)
      await setLastBackup(Date.now())
    } catch (e) {
      setJob(isAbort(e) ? { kind: 'idle' } : { kind: 'error', message: describeError(e) })
    }
  }

  const choose = async (file: File) => {
    setJob({ kind: 'working', label: 'Reading the backup', progress: 0 })
    try {
      const opened = await openBackup(file)
      setJob({ kind: 'idle' })
      setBackup(opened)
    } catch (e) {
      setJob({ kind: 'error', message: describeError(e) })
    }
  }

  const restore = async (replaceExisting: boolean) => {
    const label = 'Restoring your videos'
    abort.current = new AbortController()
    setJob({ kind: 'working', label, progress: 0 })
    try {
      const result = await restoreBackup(storage, backup!, { replaceExisting, signal: abort.current.signal, onProgress: report(label) })
      setJob({ kind: 'imported', result })
    } catch (e) {
      setJob(isAbort(e) ? { kind: 'idle' } : { kind: 'error', message: describeError(e) })
    }
    await loadLibrary()
  }

  const here = new Set(videos.map((v) => v.id))
  const already = backup?.videos.filter((v) => here.has(v.id)).length ?? 0
  const fresh = (backup?.videos.length ?? 0) - already

  return (
    <Card title="Backup">
      <p className="leading-6">
        <strong className="font-semibold">Your videos are saved only on this device.</strong> If it's lost, or the browser's data is cleared, they're gone. Export a backup regularly and keep it somewhere else.
      </p>
      <p className="mt-2 text-sm leading-6 text-muted">{lastBackupAt ? `Last backup: ${formatDate(lastBackupAt)}` : "You haven't made a backup yet."}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" icon={Download} disabled={working || !count} onClick={exportAll}>Export backup</Button>
        <Button icon={Upload} disabled={working} onClick={() => input.current?.click()}>Import backup</Button>
        <input ref={input} type="file" hidden data-testid="backup-input" onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void choose(file)
        }} />
      </div>

      <div aria-live="polite" className="mt-4 empty:hidden">
        {job.kind === 'working' && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium tabular-nums">{job.label}, {Math.round(job.progress * 100)}%</p>
              <Button variant="ghost" onClick={() => abort.current?.abort()}>Stop</Button>
            </div>
            <ProgressBar label={job.label} value={job.progress} />
          </div>
        )}
        {job.kind === 'exported' && (
          <div className="rounded-xl bg-sunk p-4 leading-6">
            <p className="font-semibold">Your backup is ready</p>
            <p>{plural(job.count, 'video')}, {formatBytes(job.blob.size)}. {!isIOS() && "It should be in your downloads."}</p>
            {job.missing.length > 0 && <p className="mt-2">These videos' files are missing from this device, so only their details were backed up: {job.missing.join(', ')}.</p>}
            <Button className="mt-3" icon={Download} onClick={() => void saveFile(job.blob, job.name)}>{isIOS() ? 'Save backup file' : 'Download again'}</Button>
          </div>
        )}
        {job.kind === 'imported' && (
          <div className="rounded-xl bg-sunk p-4 leading-6">
            <p className="font-semibold">Import finished</p>
            <p>
              {[
                `${plural(job.result.added, 'video')} added`,
                job.result.replaced && `${job.result.replaced} replaced`,
                job.result.skipped && `${job.result.skipped} already here and left as is`,
              ].filter(Boolean).join(', ')}.
            </p>
            {job.result.failed.map((f, i) => <p key={i} className="mt-2">“{f.title}” couldn't be restored. {f.reason}</p>)}
          </div>
        )}
        {job.kind === 'error' && <Notice onDismiss={() => setJob({ kind: 'idle' })}>{job.message}</Notice>}
      </div>

      {backup && (
        <Confirm
          title={`Import ${plural(backup.videos.length, 'video')}?`}
          body={
            <>
              <p>This backup was made on {formatDate(backup.exportedAt)}. Nothing in your library will be deleted.</p>
              {already > 0 && <p className="mt-2">{already === 1 ? '1 of these videos is' : `${already} of these videos are`} already here. Choose whether to keep their current details or use the ones from the backup.</p>}
            </>
          }
          onClose={() => setBackup(null)}
          actions={[
            ...(already
              ? [
                  { label: fresh ? `Add ${plural(fresh, 'missing video')}, keep the rest as is` : 'Keep everything as it is now', variant: 'primary' as const, run: () => void restore(false) },
                  { label: 'Use the backup for all of them', run: () => void restore(true) },
                ]
              : [{ label: 'Import', variant: 'primary' as const, run: () => void restore(false) }]),
            { label: 'Cancel', variant: 'ghost' as const, run: () => {} },
          ]}
        />
      )}
      {leaving && (
        <Confirm
          title="Stop and leave?"
          body="This isn't finished yet. If you leave now it will stop."
          onClose={() => setLeaving(null)}
          actions={[
            { label: 'Stay here', variant: 'primary', run: () => {} },
            { label: 'Stop and leave', run: () => { abort.current?.abort(); leaving() } },
          ]}
        />
      )}
    </Card>
  )
}

function InstallCard() {
  const ready = canInstall.use((s) => s.ready)
  if (matchMedia('(display-mode: standalone)').matches) return null
  return (
    <Card title="Install the app">
      <p className="leading-6 text-muted">
        {isIOS()
          ? 'In Safari, tap the Share button, then “Add to Home Screen”. Do this before adding videos: the installed app keeps its own separate library.'
          : ready
            ? 'Open ClipVault from your home screen or desktop, in its own window. It works without an internet connection.'
            : 'Open your browser\'s menu and choose “Install” or “Add to Home screen”. ClipVault then opens in its own window and works without an internet connection.'}
      </p>
      {ready && <Button className="mt-4" icon={Download} onClick={() => void install()}>Install ClipVault</Button>}
    </Card>
  )
}

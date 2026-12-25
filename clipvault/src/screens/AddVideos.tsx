import { ArrowLeft, ArrowRight, Check, FileVideo, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useObjectUrl, useVideoFile } from '../components/hooks'
import { Button, Confirm, IconButton, Notice, ProgressBar } from '../components/ui'
import { DetailsFields, PreviewWithFramePicker } from '../components/VideoForm'
import { formatBytes, plural } from '../lib/format'
import { addFiles, clearRejected, discardAllDrafts, discardDraft, drafts, reattachFile, retryUpload, saveDraft, setDraftThumb, updateDraft, type Draft } from '../state/drafts'
import { goBack, navigate, setGuard } from '../state/router'
import { showToast } from '../state/toasts'

export function AddVideos() {
  const { list, rejected } = drafts.use((s) => s)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const [removing, setRemoving] = useState<Draft | null>(null)

  const index = Math.max(0, list.findIndex((d) => d.id === activeId))
  const active = list[index] as Draft | undefined

  useEffect(() => void scrollTo(0, 0), [active?.id])

  const unsaved = list.length > 0
  useEffect(() => {
    if (!unsaved) return
    setGuard((proceed) => setLeaving(() => proceed))
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => {
      setGuard(null)
      removeEventListener('beforeunload', warn)
    }
  }, [unsaved])

  const copying = list.filter((d) => d.upload === 'waiting' || d.upload === 'copying')
  const totalBytes = list.reduce((n, d) => n + d.size, 0) || 1
  const overall = list.reduce((n, d) => n + d.copied, 0) / totalBytes

  const save = async () => {
    const show = (d: Draft) => {
      setActiveId(d.id)
      setShowErrors(true)
    }
    const untitled = list.find((d) => !d.details.title.trim())
    if (untitled) {
      show(untitled)
      setTimeout(() => document.querySelector<HTMLElement>('[data-title-input]')?.focus())
      return
    }
    const stuck = list.find((d) => !d.complete)
    if (stuck) return show(stuck)
    setSaving(true)
    let saved = 0
    let failed: Draft | undefined
    for (const d of list) {
      if (await saveDraft(d.id)) saved++
      else failed ??= d
    }
    setSaving(false)
    if (saved) showToast(`Added ${plural(saved, 'video')} to Ready`)
    if (failed) show(failed)
    else {
      setGuard(null)
      navigate('ready', null, { replace: true })
    }
  }

  return (
    <div className="mx-auto max-w-5xl pt-2 lg:pt-6">
      <header className="mb-6 flex items-center gap-2">
        <IconButton icon={ArrowLeft} label="Back" className="-ml-3" onClick={() => goBack('ready')} />
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{list.length > 1 ? `Add ${list.length} videos` : 'Add video'}</h1>
      </header>

      {rejected.length > 0 && (
        <div className="mb-6">
          <Notice onDismiss={clearRejected}>
            {rejected.map((r) => <p key={r}>{r}</p>)}
          </Notice>
        </div>
      )}

      {!active ? (
        <DropZone />
      ) : (
        <>
          <div className="mb-8 flex items-stretch gap-3 overflow-x-auto p-1" role="group" aria-label="Videos being added">
            {list.map((d, i) => <DraftTile key={d.id} draft={d} number={i + 1} current={d.id === active.id} onClick={() => setActiveId(d.id)} />)}
            <DropZone small />
          </div>

          <DraftEditor
            key={active.id}
            draft={active}
            titleError={showErrors && !active.details.title.trim() ? 'Add a title to save this video.' : undefined}
            onRemove={() => setRemoving(active)}
          />

          <div className="safe-bottom sticky bottom-0 z-30 -mx-4 mt-8 border-t border-line bg-bg px-4 sm:-mx-8 sm:px-8">
            <div className="flex items-center justify-end gap-2 py-4">
              <p role="status" className="mr-auto text-sm leading-5 text-muted tabular-nums">
                {copying.length ? `Storing ${plural(copying.length, 'video')}, ${Math.round(overall * 100)}%` : ''}
              </p>
              {index < list.length - 1 && (
                <Button onClick={() => setActiveId(list[index + 1].id)}>Next <ArrowRight size={18} aria-hidden /></Button>
              )}
              <Button variant="primary" disabled={saving || copying.length > 0} onClick={save}>
                {saving ? 'Saving…' : list.length > 1 ? `Save all ${list.length}` : 'Save video'}
              </Button>
            </div>
          </div>
        </>
      )}

      {leaving && (
        <Confirm
          title="Leave without saving?"
          body={`${plural(list.length, 'video')} ${list.length === 1 ? "hasn't" : "haven't"} been saved to your library yet.`}
          onClose={() => setLeaving(null)}
          actions={[
            { label: 'Keep editing', variant: 'primary', run: () => {} },
            { label: 'Finish later', run: leaving },
            { label: list.length === 1 ? 'Discard video' : 'Discard all', variant: 'ghost', run: () => { void discardAllDrafts(); leaving() } },
          ]}
        />
      )}
      {removing && (
        <Confirm
          title="Remove this video?"
          body={`“${removing.details.title.trim() || removing.fileName}” and anything you typed for it will be removed. The original on your device isn't affected.`}
          onClose={() => setRemoving(null)}
          actions={[
            { label: 'Remove', variant: 'primary', run: () => void discardDraft(removing.id) },
            { label: 'Cancel', run: () => {} },
          ]}
        />
      )}
    </div>
  )
}

function DropZone({ small = false }: { small?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const picker = (
    <input ref={input} type="file" accept="video/*" multiple hidden data-testid="file-input" onChange={(e) => {
      addFiles([...(e.target.files ?? [])])
      e.target.value = ''
    }} />
  )
  if (small)
    return (
      <button type="button" className="flex w-24 shrink-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-edge text-sm font-semibold hover:bg-sunk" onClick={() => input.current?.click()}>
        <Upload size={20} aria-hidden /> Add more
        {picker}
      </button>
    )
  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-edge bg-surface px-6 py-12 text-center">
      <Upload size={40} strokeWidth={1.5} aria-hidden className="mb-6 text-muted" />
      <h2 className="text-2xl font-bold">
        <span className="hidden lg:inline">Drop your videos here</span>
        <span className="lg:hidden">Choose your videos</span>
      </h2>
      <p className="mt-2 max-w-sm leading-6 text-muted">Pick one or several at once. They're stored privately on this device and never uploaded anywhere.</p>
      <Button variant="primary" className="mt-8 min-h-12 px-6" onClick={() => input.current?.click()}>Choose videos</Button>
      {picker}
    </div>
  )
}

function DraftTile({ draft, number, current, onClick }: { draft: Draft; number: number; current: boolean; onClick: () => void }) {
  const thumb = useObjectUrl(draft.thumb)
  const busy = draft.upload === 'waiting' || draft.upload === 'copying'
  const problem = draft.upload === 'failed' || draft.upload === 'missing' || !!draft.error
  const titled = !!draft.details.title.trim()
  const state = problem ? 'needs attention' : busy ? 'storing' : titled ? 'ready to save' : 'needs a title'
  return (
    <button type="button" aria-current={current} aria-label={`Video ${number}: ${draft.details.title.trim() || draft.fileName}, ${state}`} className={`w-24 shrink-0 rounded-xl p-1 text-left ${current ? 'outline-2 outline-accent' : 'hover:bg-sunk'}`} onClick={onClick}>
      <span className="relative flex aspect-4/5 items-center justify-center overflow-hidden rounded-lg bg-sunk text-muted">
        {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <FileVideo size={24} aria-hidden />}
        {problem && <span className="absolute top-1 right-1 rounded-full bg-film p-1 text-accent"><TriangleAlert size={14} aria-hidden /></span>}
        {!problem && !busy && titled && <span className="absolute top-1 right-1 rounded-full bg-film p-1 text-on-film"><Check size={14} strokeWidth={3} aria-hidden /></span>}
        {busy && <span className="absolute inset-x-1.5 bottom-1.5"><ProgressBar label="Storing" value={draft.copied / draft.size} /></span>}
      </span>
      <span className={`mt-1.5 block truncate px-0.5 text-xs leading-4 ${titled ? 'font-medium' : 'text-muted'}`}>{draft.details.title.trim() || 'Needs a title'}</span>
    </button>
  )
}

function DraftEditor({ draft, titleError, onRemove }: { draft: Draft; titleError?: string; onRemove: () => void }) {
  // A draft from an earlier visit has no original file any more, so read the stored copy.
  const stored = useVideoFile(draft.file || !draft.complete ? null : draft)
  const file = draft.file ?? (stored.phase === 'ready' ? stored.file : null)
  const replacement = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const busy = draft.upload === 'waiting' || draft.upload === 'copying'

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-12">
      <div className="lg:sticky lg:top-8 lg:self-start">
        {draft.upload === 'missing' ? (
          <Notice
            action={
              <>
                <Button onClick={() => replacement.current?.click()}>Choose the video again</Button>
                <input ref={replacement} type="file" accept="video/*" hidden onChange={(e) => {
                  const next = e.target.files?.[0]
                  e.target.value = ''
                  if (next) setProblem(reattachFile(draft.id, next))
                }} />
              </>
            }
          >
            ClipVault closed before “{draft.fileName}” was fully stored. Everything you typed is still here. {problem}
          </Notice>
        ) : (
          <PreviewWithFramePicker file={file} thumb={draft.thumb} playable={draft.playable !== false} onThumb={(t) => setDraftThumb(draft.id, t)} />
        )}
        <div className="mt-4 space-y-3">
          {draft.error && (
            <Notice action={draft.upload === 'failed' && <Button onClick={() => retryUpload(draft.id)}>Try again</Button>}>
              {draft.error} What you've typed is safe.
            </Notice>
          )}
          {busy && <ProgressBar label={`Storing ${draft.fileName}`} value={draft.copied / draft.size} />}
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-sm leading-5 text-muted">
              <span className="block truncate">{draft.fileName}</span>
              <span className="tabular-nums">{draft.upload === 'copying' ? `${formatBytes(draft.copied)} of ${formatBytes(draft.size)} stored` : draft.upload === 'waiting' ? 'Waiting to be stored' : formatBytes(draft.size)}</span>
            </p>
            <IconButton icon={Trash2} label="Remove this video" onClick={onRemove} />
          </div>
        </div>
      </div>
      <DetailsFields details={draft.details} titleError={titleError} onChange={(change) => updateDraft(draft.id, change)} />
    </div>
  )
}

import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useVideoFile } from '../components/hooks'
import { Button, Confirm, IconButton, Notice } from '../components/ui'
import { DetailsFields, PreviewWithFramePicker } from '../components/VideoForm'
import { describeError } from '../lib/errors'
import type { VideoDetails, VideoRecord } from '../lib/types'
import { saveDetails } from '../state/library'
import { goBack, setGuard } from '../state/router'
import { showToast } from '../state/toasts'
import { storage } from '../storage'

const pick = ({ title, description, caption, hashtags, platforms, notes, favorite }: VideoRecord): VideoDetails => ({
  title, description, caption, hashtags, platforms, notes, favorite,
})

export function EditVideo({ video }: { video: VideoRecord }) {
  const [original] = useState(() => pick(video))
  const [details, setDetails] = useState(original)
  const [newThumb, setNewThumb] = useState<Blob | null>(null)
  const [savedThumb, setSavedThumb] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const file = useVideoFile(video)
  const changed = useMemo(() => newThumb !== null || JSON.stringify(details) !== JSON.stringify(original), [details, original, newThumb])
  const back = () => goBack(video.status, video.id)

  useEffect(() => {
    scrollTo(0, 0)
    storage.getThumbnail(video.id).then(setSavedThumb, () => {})
  }, [video.id])

  useEffect(() => {
    if (!changed) return
    setGuard((proceed) => setLeaving(() => proceed))
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => {
      setGuard(null)
      removeEventListener('beforeunload', warn)
    }
  }, [changed])

  const save = async () => {
    setTried(true)
    if (!details.title.trim()) return document.querySelector<HTMLElement>('[data-title-input]')?.focus()
    setSaving(true)
    try {
      if (changed) await saveDetails(video.id, { ...details, title: details.title.trim() }, newThumb)
      setGuard(null)
      showToast('Changes saved')
      back()
    } catch (e) {
      setError(`${describeError(e)} Your changes are still here.`)
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl pt-2 lg:pt-6">
      <header className="mb-6 flex items-center gap-2">
        <IconButton icon={ArrowLeft} label="Back" className="-ml-3" onClick={back} />
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Edit video</h1>
      </header>
      <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-12">
        <div className="lg:sticky lg:top-8 lg:self-start">
          {file.phase === 'missing' ? (
            <Notice>The video file is missing from this device. You can still edit its details.</Notice>
          ) : (
            <PreviewWithFramePicker file={file.phase === 'ready' ? file.file : null} thumb={newThumb ?? savedThumb} playable={video.meta !== null} onThumb={setNewThumb} />
          )}
        </div>
        <DetailsFields details={details} titleError={tried && !details.title.trim() ? 'Add a title to save this video.' : undefined} onChange={(c) => setDetails((d) => ({ ...d, ...c }))} />
      </div>
      <div className="safe-bottom sticky bottom-0 z-30 -mx-4 mt-8 border-t border-line bg-bg px-4 sm:-mx-8 sm:px-8">
        {error && <div className="pt-4"><Notice onDismiss={() => setError('')}>{error}</Notice></div>}
        <div className="flex justify-end gap-2 py-4">
          <Button onClick={back}>Cancel</Button>
          <Button variant="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </div>
      {leaving && (
        <Confirm
          title="Leave without saving?"
          body="You have changes that haven't been saved."
          onClose={() => setLeaving(null)}
          actions={[
            { label: 'Keep editing', variant: 'primary', run: () => {} },
            { label: 'Discard changes', run: leaving },
          ]}
        />
      )}
    </div>
  )
}

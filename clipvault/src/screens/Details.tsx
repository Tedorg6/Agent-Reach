import { Check, CircleCheck, Download, Heart, Pencil, Trash2, Undo2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PlatformIcon } from '../components/PlatformIcon'
import { useObjectUrl, useThumbnail, useVideoFile } from '../components/hooks'
import { Button, Confirm, CopyButton, Dialog, IconButton, Notice } from '../components/ui'
import { saveFile } from '../lib/browser'
import { formatBytes, formatDate, formatDuration, safeFileName } from '../lib/format'
import { captionWithTags } from '../lib/hashtags'
import { ORIENTATION_LABEL, PLATFORM_LABEL, type VideoRecord } from '../lib/types'
import { deleteVideos, markUsed, moveToReady, toggleFavorite } from '../state/library'
import { navigate } from '../state/router'

export function Details({ video, onClose }: { video: VideoRecord; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false)
  const [broken, setBroken] = useState(false)
  const file = useVideoFile(video)
  const url = useObjectUrl(file.phase === 'ready' ? file.file : null)
  const { url: poster } = useThumbnail(video)
  const used = video.status === 'used'
  const { meta } = video
  const download = () => file.phase === 'ready' && void saveFile(file.file, safeFileName(video.title, video.fileName))

  return (
    <Dialog label={video.title} shape="panel" onClose={onClose}>
      {(close) => (
        <>
          <div className="safe-top border-b border-line">
            <div className="flex items-center gap-1 p-2">
              <IconButton icon={X} label="Close" onClick={close} />
              <span className="flex-1" />
              <button type="button" aria-label="Favorite" aria-pressed={video.favorite} title="Favorite" className={`flex size-11 items-center justify-center rounded-xl hover:bg-sunk ${video.favorite ? 'text-accent' : ''}`} onClick={() => toggleFavorite(video.id)}>
                <Heart size={20} aria-hidden fill={video.favorite ? 'currentColor' : 'none'} />
              </button>
              <IconButton icon={Download} label="Download video" disabled={file.phase !== 'ready'} className="disabled:opacity-50" onClick={download} />
              <IconButton icon={Pencil} label="Edit" onClick={() => navigate('edit', video.id)} />
              <IconButton icon={Trash2} label="Delete" onClick={() => setDeleting(true)} />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-center bg-film" style={{ aspectRatio: meta ? `${meta.width} / ${meta.height}` : '16 / 9', maxHeight: '56dvh', width: '100%' }}>
              {url && !broken && (
                <video src={url} poster={poster} controls playsInline preload="metadata" aria-label={video.title} className="size-full object-contain" onError={() => setBroken(true)} />
              )}
            </div>
            <div className="space-y-6 p-6">
              {broken && (
                <Notice action={<Button icon={Download} onClick={download}>Download video</Button>}>
                  This browser can't play this type of video. The file is safe: download it to watch or post it, or open ClipVault in another browser.
                </Notice>
              )}
              {file.phase === 'missing' && <Notice>The video file is missing from this device. Its details are still here. If you have a backup, import it in Settings to bring the file back.</Notice>}

              <div>
                {used && (
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-used">
                    <Check size={16} strokeWidth={3} aria-hidden /> Used on {formatDate(video.usedAt!)}
                  </p>
                )}
                <div className="flex items-start gap-2">
                  <h2 data-field="title" className="min-w-0 flex-1 text-2xl leading-8 font-bold break-words">{video.title}</h2>
                  <CopyButton text={video.title} label="Copy title" className="-mt-1.5" />
                </div>
                <p className="mt-1 text-sm leading-6 text-muted">
                  {[meta && formatDuration(meta.duration), meta && ORIENTATION_LABEL[meta.orientation], meta && `${meta.width} × ${meta.height}`, formatBytes(video.size), `Added ${formatDate(video.addedAt)}`].filter(Boolean).join('  ·  ')}
                </p>
                {video.platforms.length > 0 && (
                  <ul aria-label="Platforms" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
                    {video.platforms.map((p) => (
                      <li key={p} className="flex items-center gap-1.5"><PlatformIcon platform={p} /> {PLATFORM_LABEL[p]}</li>
                    ))}
                  </ul>
                )}
              </div>

              <CopyButton variant="solid" className="w-full" label="Copy caption and hashtags" text={captionWithTags(video.caption, video.hashtags)}>
                Copy caption + hashtags
              </CopyButton>

              <Section title="Caption" copy={video.caption} />
              <Section title="Hashtags" copy={video.hashtags.join(' ')} />
              <Section title="Description" copy={video.description} />
              {video.notes.trim() && (
                <section>
                  <h3 className="font-sans font-semibold">Private notes</h3>
                  <p className="mt-1 leading-6 break-words whitespace-pre-wrap">{video.notes}</p>
                </section>
              )}
            </div>
          </div>

          <div className="safe-bottom border-t border-line">
            <div className="p-4">
              {used ? (
                <Button icon={Undo2} className="w-full" onClick={() => { close(); moveToReady(video.id) }}>Move back to Ready</Button>
              ) : (
                <Button variant="primary" icon={CircleCheck} className="min-h-12 w-full" onClick={() => { close(); markUsed(video.id) }}>Mark as used</Button>
              )}
            </div>
          </div>

          {deleting && (
            <Confirm
              title={`Delete “${video.title}”?`}
              body="The video file and all its details will be permanently removed from this device. This can't be undone."
              onClose={() => setDeleting(false)}
              actions={[
                { label: 'Delete video', variant: 'primary', run: () => void deleteVideos([video.id]).then((ok) => ok && onClose()) },
                { label: 'Cancel', run: () => {} },
              ]}
            />
          )}
        </>
      )}
    </Dialog>
  )
}

function Section({ title, copy }: { title: string; copy: string }): ReactNode {
  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-sans font-semibold">{title}</h3>
        <CopyButton text={copy} label={`Copy ${title.toLowerCase()}`} className="-mr-2" />
      </div>
      <p data-field={title.toLowerCase()} className={`leading-6 break-words whitespace-pre-wrap ${copy.trim() ? '' : 'text-muted'}`}>
        {copy.trim() ? copy : `No ${title.toLowerCase()} yet`}
      </p>
    </section>
  )
}

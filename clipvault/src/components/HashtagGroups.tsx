import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { describeError } from '../lib/errors'
import { plural } from '../lib/format'
import { mergeTags } from '../lib/hashtags'
import type { HashtagGroup } from '../lib/types'
import { library, removeGroup, saveGroup } from '../state/library'
import { HashtagInput } from './HashtagInput'
import { Button, Confirm, Dialog, IconButton, Notice } from './ui'

/** Used in the video form: add a whole group with one tap, or save the current tags as one. */
export function GroupPicker({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const groups = library.use((s) => s.groups)
  const [editing, setEditing] = useState(false)
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {groups.map((g) => (
        <Button key={g.id} icon={Plus} className="max-w-full" aria-label={`Add hashtag group ${g.name}, ${plural(g.tags.length, 'hashtag')}`} onClick={() => onChange(mergeTags(tags, g.tags))}>
          <span className="truncate">{g.name}</span>
          <span className="font-medium text-muted tabular-nums">{g.tags.length}</span>
        </Button>
      ))}
      <Button variant="ghost" icon={FolderPlus} onClick={() => setEditing(true)}>
        {tags.length ? 'Save these as a group' : 'New hashtag group'}
      </Button>
      {editing && <GroupEditor group={{ id: crypto.randomUUID(), name: '', tags }} isNew onClose={() => setEditing(false)} />}
    </div>
  )
}

export function GroupManager() {
  const groups = library.use((s) => s.groups)
  const [editing, setEditing] = useState<{ group: HashtagGroup; isNew: boolean } | null>(null)
  const [deleting, setDeleting] = useState<HashtagGroup | null>(null)
  const [error, setError] = useState('')
  return (
    <>
      {groups.length > 0 && (
        <ul className="mb-4 divide-y divide-line">
          {groups.map((g) => (
            <li key={g.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{g.name}</p>
                <p className="truncate text-sm leading-6 text-muted">{g.tags.join(' ')}</p>
              </div>
              <IconButton icon={Pencil} label={`Edit ${g.name}`} onClick={() => setEditing({ group: g, isNew: false })} />
              <IconButton icon={Trash2} label={`Delete ${g.name}`} onClick={() => setDeleting(g)} />
            </li>
          ))}
        </ul>
      )}
      {error && <div className="mb-4"><Notice onDismiss={() => setError('')}>{error}</Notice></div>}
      <Button icon={FolderPlus} onClick={() => setEditing({ group: { id: crypto.randomUUID(), name: '', tags: [] }, isNew: true })}>New hashtag group</Button>
      {editing && <GroupEditor {...editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm
          title={`Delete the “${deleting.name}” group?`}
          body="Videos that already use these hashtags keep them."
          onClose={() => setDeleting(null)}
          actions={[
            { label: 'Delete group', variant: 'primary', run: () => void removeGroup(deleting.id).catch((e) => setError(describeError(e))) },
            { label: 'Cancel', run: () => {} },
          ]}
        />
      )}
    </>
  )
}

function GroupEditor({ group, isNew, onClose }: { group: HashtagGroup; isNew: boolean; onClose: () => void }) {
  const ids = useId()
  const [name, setName] = useState(group.name)
  const [tags, setTags] = useState(group.tags)
  const [error, setError] = useState('')
  const title = isNew ? 'New hashtag group' : 'Edit hashtag group'

  const save = async (close: () => void) => {
    const clean = name.trim()
    if (!clean) return setError('Give the group a name, for example “Travel”.')
    if (!tags.length) return setError('Add at least one hashtag to the group.')
    if (library.get().groups.some((g) => g.id !== group.id && g.name.toLowerCase() === clean.toLowerCase()))
      return setError(`You already have a group called “${clean}”. Choose another name.`)
    try {
      await saveGroup({ id: group.id, name: clean, tags })
      close()
    } catch (e) {
      setError(describeError(e))
    }
  }

  return (
    <Dialog label={title} onClose={onClose}>
      {(close) => (
        <div className="safe-bottom overflow-y-auto">
          <div className="space-y-6 p-6">
            <h2 className="text-xl font-bold">{title}</h2>
            <div>
              <label htmlFor={`${ids}-name`} className="mb-2 block font-semibold">Name</label>
              <input id={`${ids}-name`} className="field" value={name} placeholder="Fitness" onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="min-h-40">
              <label htmlFor={`${ids}-tags`} className="mb-2 block font-semibold">Hashtags</label>
              <HashtagInput id={`${ids}-tags`} tags={tags} onChange={setTags} />
            </div>
            {error && <Notice>{error}</Notice>}
            <div className="flex gap-2">
              <Button variant="primary" className="flex-1" onClick={() => save(close)}>Save group</Button>
              <Button onClick={close}>Cancel</Button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}

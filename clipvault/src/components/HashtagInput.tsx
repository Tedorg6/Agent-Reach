import { X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { hasSeparator, mergeTags, parseTags, suggestTags } from '../lib/hashtags'
import { useKnownTags } from '../state/library'

export function HashtagInput({ id, tags, onChange }: { id?: string; tags: string[]; onChange: (tags: string[]) => void }) {
  const listId = useId()
  const known = useKnownTags()
  const [text, setText] = useState('')
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(false)
  const suggestions = useMemo(() => suggestTags(text, known, tags), [text, known, tags])
  const showing = open && suggestions.length > 0

  const add = (added: string[]) => {
    onChange(mergeTags(tags, added))
    setText('')
    setActive(-1)
  }

  return (
    <div className="relative">
      <div className="field flex flex-wrap items-center gap-2 p-2 focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-ink">
        {tags.map((tag) => (
          <span key={tag} className="inline-flex max-w-full items-center rounded-lg bg-sunk pl-3 text-[0.9375rem] font-medium">
            <span className="truncate">{tag}</span>
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink lg:h-9 lg:w-9"
              onClick={() => onChange(tags.filter((t) => t !== tag))}
            >
              <X size={16} aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          placeholder={tags.length ? 'Add another' : 'Type or paste hashtags'}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="enter"
          role="combobox"
          aria-expanded={showing}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
          className="h-11 min-w-32 flex-1 bg-transparent px-2 text-base outline-none lg:h-9"
          onChange={(e) => {
            const value = e.target.value
            setOpen(true)
            setActive(-1)
            // Covers typing, pasting and phone keyboards, which don't report key presses reliably.
            if (hasSeparator(value)) add(parseTags(value))
            else setText(value)
          }}
          onPaste={(e) => {
            // Read directly, because a text box would turn line breaks into nothing.
            const pasted = e.clipboardData.getData('text')
            if (!pasted) return
            e.preventDefault()
            add(parseTags(`${text}${pasted}`))
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              if (showing && active >= 0) add([suggestions[active]])
              else if (text.trim()) add(parseTags(text))
            } else if (e.key === 'Backspace' && !text && tags.length) {
              onChange(tags.slice(0, -1))
            } else if (showing && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive((a) => (a + step + suggestions.length + (a < 0 && step < 0 ? 1 : 0)) % suggestions.length)
            } else if (e.key === 'Escape' && showing) {
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false)
            if (text.trim()) add(parseTags(text))
          }}
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Hashtags you've used before" hidden={!showing} className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-float">
        {suggestions.map((tag, i) => (
          <li
            key={tag}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className={`flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-[0.9375rem] hover:bg-sunk ${i === active ? 'bg-sunk' : ''}`}
            // Keeps focus in the text box, so blur doesn't add the half-typed tag.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => add([tag])}
          >
            {tag}
          </li>
        ))}
      </ul>
    </div>
  )
}

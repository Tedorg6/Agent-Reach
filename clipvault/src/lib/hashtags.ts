/** Characters that end one hashtag and start the next. */
const SEPARATORS = /[\s,;#＃]+/u
/** Punctuation that platforms do not allow inside a hashtag. Letters, numbers, _ and emoji stay. */
const NOT_ALLOWED = /[!-/:-@[-^`{-~“”‘’…–—·•]/gu

export function normalizeTag(raw: string): string {
  const body = raw.replace(/[\s#＃]/gu, '').replace(NOT_ALLOWED, '')
  return body ? `#${body}` : ''
}

export const hasSeparator = (text: string) => /[\s,;]/u.test(text) || /.[#＃]/u.test(text)

export function parseTags(text: string): string[] {
  return mergeTags([], text.split(SEPARATORS))
}

/** Adds tags to a list, skipping any already there. Upper and lower case count as the same. */
export function mergeTags(existing: string[], added: string[]): string[] {
  const result = [...existing]
  const seen = new Set(existing.map((t) => t.toLowerCase()))
  for (const raw of added) {
    const tag = normalizeTag(raw)
    if (!tag || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    result.push(tag)
  }
  return result
}

/** Every hashtag in use, most used first. */
export function countTags(lists: string[][]): string[] {
  const counts = new Map<string, { tag: string; count: number }>()
  for (const list of lists) {
    for (const tag of list) {
      const entry = counts.get(tag.toLowerCase())
      if (entry) entry.count++
      else counts.set(tag.toLowerCase(), { tag, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).map((e) => e.tag)
}

export function suggestTags(typed: string, known: string[], chosen: string[], limit = 6): string[] {
  const query = normalizeTag(typed).slice(1).toLowerCase()
  if (!query) return []
  const taken = new Set(chosen.map((t) => t.toLowerCase()))
  const open = known.filter((t) => !taken.has(t.toLowerCase()))
  const starts = open.filter((t) => t.slice(1).toLowerCase().startsWith(query))
  const contains = open.filter((t) => t.slice(2).toLowerCase().includes(query) && !starts.includes(t))
  return [...starts, ...contains].slice(0, limit)
}

export function captionWithTags(caption: string, tags: string[]): string {
  return [caption, tags.join(' ')].filter((part) => part.trim()).join('\n\n')
}

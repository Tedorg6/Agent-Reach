import { useSyncExternalStore } from 'react'

/**
 * Hash routes, so the phone's Back button closes things as expected:
 *   #/ready  #/ready/<id>  #/used  #/used/<id>  #/add  #/edit/<id>  #/settings
 */
export type Page = 'ready' | 'used' | 'add' | 'edit' | 'settings'
export interface Route {
  page: Page
  id: string | null
}

const PAGES: Page[] = ['ready', 'used', 'add', 'edit', 'settings']

function parse(hash: string): Route {
  const [page, id] = hash.replace(/^#\/?/, '').split('/')
  return PAGES.includes(page as Page) ? { page: page as Page, id: id || null } : { page: 'ready', id: null }
}

let current = location.hash
let route = parse(current)
let steps = 0
const listeners = new Set<() => void>()

/** Asked before leaving a page with unsaved work. Call proceed() to leave. */
type Guard = (proceed: () => void) => void
let guard: Guard | null = null
export const setGuard = (next: Guard | null) => void (guard = next)

function show(hash: string) {
  current = hash
  route = parse(hash)
  listeners.forEach((l) => l())
}

addEventListener('hashchange', () => {
  if (location.hash === current) return
  if (guard) {
    // Stay put until the person decides. Going back then lands where they were heading.
    history.pushState(null, '', current || '#/ready')
    guard(() => {
      guard = null
      history.back()
    })
    return
  }
  show(location.hash)
})

const go = (hash: string, replace: boolean) => {
  if (replace) history.replaceState(null, '', hash)
  else {
    history.pushState(null, '', hash)
    steps++
  }
  show(hash)
}

export function navigate(page: Page, id?: string | null, { replace = false } = {}) {
  const hash = `#/${page}${id ? `/${id}` : ''}`
  if (hash === current) return
  if (guard) guard(() => ((guard = null), go(hash, replace)))
  else go(hash, replace)
}

/** Goes back if we came from inside the app, otherwise opens the given page. */
export function goBack(fallback: Page, id?: string | null): void {
  if (guard) return guard(() => ((guard = null), goBack(fallback, id)))
  if (steps > 0) {
    steps--
    history.back()
  } else navigate(fallback, id, { replace: true })
}

export const useRoute = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => route,
  )

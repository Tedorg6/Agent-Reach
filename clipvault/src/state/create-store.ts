import { useSyncExternalStore } from 'react'

/** A very small store: read it anywhere, subscribe to a slice of it in components. */
export function createStore<T extends object>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  return {
    get: () => state,
    set(patch: Partial<T>) {
      state = { ...state, ...patch }
      listeners.forEach((l) => l())
    },
    subscribe,
    /** The selector must return part of the state as is, not build a new object. */
    use: <S,>(select: (state: T) => S): S => useSyncExternalStore(subscribe, () => select(state)),
  }
}

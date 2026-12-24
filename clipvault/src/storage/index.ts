import { IndexedDbStorage } from './indexeddb'
import type { LibraryStorage } from './types'

/** The one place that decides where the library is kept. Swap this to add cloud sync. */
export const storage: LibraryStorage = new IndexedDbStorage()

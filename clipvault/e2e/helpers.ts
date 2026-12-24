import { expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

export const DETAILS = {
  title: 'Morning run in Lisbon',
  caption: 'Up before the trams.\nWho else runs at 6am? 🏃',
  description: 'A slow lap of Alfama.\n\nShot on a phone, "one take".',
  notes: 'Post on a Tuesday',
  tags: ['#lisbon', '#running', '#morning', '#travel', '#fitness'],
}

export async function pickFiles(page: Page, ...names: string[]) {
  await page.getByTestId('file-input').first().setInputFiles(names.map(fixture))
}

export async function addFull(page: Page, file = 'vertical.webm') {
  await page.goto('/#/add')
  await pickFiles(page, file)
  await page.getByLabel(/^Title/).fill(DETAILS.title)
  await page.getByLabel('Caption', { exact: true }).fill(DETAILS.caption)
  await page.getByLabel('Description', { exact: true }).fill(DETAILS.description)
  await page.getByLabel(/^Private notes/).fill(DETAILS.notes)
  const tags = page.getByRole('combobox', { name: 'Hashtags' })
  await tags.fill('#lisbon #running, morning travel #Lisbon fitness')
  await tags.press('Enter')
  await page.getByRole('button', { name: 'TikTok' }).click()
  await page.getByRole('button', { name: 'YouTube' }).click()
  await page.getByRole('button', { name: 'Favorite', exact: true }).click()
  await save(page)
}

export async function save(page: Page) {
  await page.getByRole('button', { name: /^Save (video|all)/ }).click()
  await expect(page.getByRole('heading', { name: 'Ready', level: 1 })).toBeVisible()
}

export async function addQuick(page: Page, ...titles: string[]) {
  await page.goto('/#/add')
  const files = ['vertical.webm', 'horizontal.webm', 'square.webm']
  await pickFiles(page, ...titles.map((_, i) => files[i % 3]))
  for (const [i, title] of titles.entries()) {
    await page.getByRole('button', { name: new RegExp(`^Video ${i + 1}:`) }).click()
    await page.getByLabel(/^Title/).fill(title)
  }
  await save(page)
}

export async function expectCounts(page: Page, ready: number, used: number) {
  await expect(page.locator('[data-count=ready]')).toHaveText(String(ready))
  await expect(page.locator('[data-count=used]')).toHaveText(String(used))
}

export const goTo = (page: Page, name: 'Ready' | 'Used') => page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${name}`) }).click()
export const card = (page: Page, title: string) => page.getByRole('article').filter({ has: page.getByRole('button', { name: title, exact: true }) })

/** Reads the raw database, including a checksum of every stored file and thumbnail. */
export const dump = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, bad) => {
      const r = indexedDB.open('clipvault')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => bad(r.error)
    })
    const all = (store: string, method: 'getAll' | 'getAllKeys') =>
      new Promise<any[]>((ok) => {
        const r = db.transaction(store).objectStore(store)[method]()
        r.onsuccess = () => ok(r.result as any[])
      })
    const hash = async (b: Blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].join()
    const [videos, thumbs, thumbKeys, chunks, chunkKeys, drafts, groups] = await Promise.all([
      all('videos', 'getAll'), all('thumbs', 'getAll'), all('thumbs', 'getAllKeys'), all('chunks', 'getAll'), all('chunks', 'getAllKeys'), all('drafts', 'getAll'), all('groups', 'getAll'),
    ])
    db.close()
    const files: Record<string, Blob[]> = {}
    chunkKeys.forEach(([id], i) => (files[id] ??= []).push(chunks[i]))
    return {
      videos: videos as any[],
      groups: groups as any[],
      drafts: drafts.length,
      fileIds: Object.keys(files),
      files: Object.fromEntries(await Promise.all(Object.entries(files).map(async ([id, parts]) => [id, await hash(new Blob(parts))]))),
      thumbs: Object.fromEntries(await Promise.all(thumbKeys.map(async (id, i) => [id, await hash(thumbs[i])]))),
    }
  })

export const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText())

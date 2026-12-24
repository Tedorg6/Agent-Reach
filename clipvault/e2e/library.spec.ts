import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addFull, addQuick, card, DETAILS, expectCounts, goTo } from './helpers'

/** Fills the database directly with many videos. */
async function seed(page: Page, count: number) {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Add your first video' })).toBeVisible()
  await page.evaluate(async (count) => {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('clipvault'); r.onsuccess = () => ok(r.result) })
    const canvas = document.createElement('canvas')
    canvas.width = 360
    canvas.height = 640
    const ctx = canvas.getContext('2d')!
    const thumbs = await Promise.all(Array.from({ length: 12 }, (_, i) => {
      const g = ctx.createLinearGradient(0, 0, 360, 640)
      g.addColorStop(0, `hsl(${(i * 47) % 360} 45% 62%)`)
      g.addColorStop(1, `hsl(${(i * 47 + 40) % 360} 40% 28%)`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 360, 640)
      return new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/jpeg'))
    }))
    const tx = db.transaction(['videos', 'thumbs'], 'readwrite')
    const names = ['Coffee at sunrise', 'Three stretches for desk days', 'Packing for a week in one bag', 'Street food tour, part 2', 'How I edit on my phone', 'Rainy day reset']
    for (let i = 0; i < count; i++) {
      const id = `seed-${String(i).padStart(4, '0')}`
      const used = i % 5 === 4
      tx.objectStore('videos').put({
        id, title: `${names[i % 6]} ${i}`, description: '', caption: `Caption number ${i}\nSecond line`, notes: '', favorite: i % 7 === 0,
        hashtags: ['#daily', '#creator', '#tips', '#more', '#again'].slice(0, i % 6), platforms: ['tiktok', 'instagram', 'youtube', 'facebook', 'other'].slice(i % 3, (i % 5) + 1),
        status: used ? 'used' : 'ready', addedAt: 1.7e12 + i * 1e6, usedAt: used ? Date.now() - i * 864e5 / 4 : null, updatedAt: 1, fileName: 'a.webm', mimeType: 'video/webm', size: 10,
        meta: { duration: 10 + i, width: 360, height: 640, orientation: ['vertical', 'horizontal', 'square'][i % 3] }, thumbVersion: 1,
      })
      tx.objectStore('thumbs').put(thumbs[i % 12], id)
    }
    await new Promise((ok) => (tx.oncomplete = ok))
    db.close()
  }, count)
  await page.reload()
  await expect(page.getByRole('article').first()).toBeVisible()
}

test('search, filters, chips and sorting', async ({ page }) => {
  await addFull(page)
  await addQuick(page, 'Alpha', 'Beta', 'Gamma')
  const titles = page.getByRole('article').getByRole('heading')
  await expect(titles).toHaveText(['Gamma', 'Beta', 'Alpha', DETAILS.title])
  const search = page.getByRole('searchbox')
  for (const text of ['lisbon run', 'trams', 'Alfama', '#fitness', 'tuesday']) {
    await search.fill(text)
    await expect(titles).toHaveText([DETAILS.title])
  }
  await search.fill('zzz')
  await expect(page.getByText('No videos match')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(titles).toHaveCount(4)

  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Horizontal' }).click()
  await dialog.getByRole('button', { name: 'Square' }).click()
  await dialog.getByRole('button', { name: 'Show 2 videos' }).click()
  await expect(titles).toHaveText(['Gamma', 'Beta'])
  await page.getByRole('button', { name: 'Remove filter Horizontal' }).click()
  await expect(titles).toHaveText(['Gamma'])
  await page.getByRole('group', { name: 'Active filters' }).getByRole('button', { name: 'Clear all' }).click()
  for (const name of ['TikTok', '#travel', 'Favorites only']) {
    await page.getByRole('button', { name: /^Filter/ }).click()
    await dialog.getByRole('button', { name, exact: true }).click()
    await dialog.getByRole('button', { name: 'Show 1 video' }).click()
    await expect(titles).toHaveText([DETAILS.title])
  }
  await page.getByRole('group', { name: 'Active filters' }).getByRole('button', { name: 'Clear all' }).click()
  const sort = page.getByLabel('Sort by')
  await sort.selectOption('Title A–Z')
  await expect(titles).toHaveText(['Alpha', 'Beta', 'Gamma', DETAILS.title])
  await sort.selectOption('Oldest added')
  await expect(titles).toHaveText([DETAILS.title, 'Alpha', 'Beta', 'Gamma'])
  await sort.selectOption('Shortest')
  await expect(titles.first()).toHaveText('Gamma')
  await sort.selectOption('Longest')
  await expect(titles.first()).toHaveText('Beta')
  await expect(sort.locator('option', { hasText: 'used' })).toHaveCount(0)
})

test('selecting several to use, move back and delete', async ({ page }) => {
  await addQuick(page, 'A', 'B', 'C')
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  for (const t of ['A', 'B']) await page.getByRole('button', { name: `Select ${t}` }).click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Mark as used' }).click()
  await expectCounts(page, 1, 2)
  await expect(page.getByText('Moved 2 videos to Used')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expectCounts(page, 3, 0)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Mark as used' }).click()
  await expectCounts(page, 0, 3)
  await goTo(page, 'Used')
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'Select C' }).click()
  await page.getByRole('toolbar').getByRole('button', { name: 'Move back' }).click()
  await expectCounts(page, 1, 2)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByRole('button', { name: 'Delete selected' }).click()
  await page.getByRole('button', { name: 'Delete 2 videos' }).click()
  await expectCounts(page, 1, 0)
})

test('hovering plays a silent preview', async ({ page }) => {
  await addQuick(page, 'Hover')
  await card(page, 'Hover').hover()
  const video = card(page, 'Hover').locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime > 0 && v.muted && !v.paused)).toBe(true)
  await page.mouse.move(0, 0)
  await expect(video).toHaveCount(0)
})

test('keyboard: open, close, check off, and focus is not lost', async ({ page }) => {
  await addQuick(page, 'A', 'B', 'C')
  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.getByRole('button', { name: 'C', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'C' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'C', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Mark “C” as used' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Mark “B” as used' })).toBeFocused()
  await expectCounts(page, 2, 1)
})

test('600 videos: quick to open, few cards in the page, smooth to check off', async ({ page }) => {
  await seed(page, 600)
  await expectCounts(page, 480, 120)
  expect(await page.getByRole('article').count()).toBeLessThan(50)
  await page.evaluate(() => scrollTo(0, 12000))
  await expect(page.getByRole('article').locator('img').first()).toBeVisible()
  expect(await page.getByRole('article').count()).toBeLessThan(60)
  const took = await page.evaluate(async () => {
    const box = document.querySelector<HTMLInputElement>('input[type=search]')!
    const start = performance.now()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'rainy')
    box.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    return performance.now() - start
  })
  expect(took).toBeLessThan(400)
  await expect(page.getByText('80 of 480 videos')).toBeVisible()
  await goTo(page, 'Used')
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
})

test('works offline and is installable', async ({ page, context }) => {
  await addQuick(page, 'Offline')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(card(page, 'Offline')).toBeVisible()
  await context.setOffline(false)
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'ClipVault', display: 'standalone' })
  for (const icon of manifest.icons) expect((await page.request.get(`/${icon.src}`)).ok()).toBe(true)
})

test('reduced motion removes the card at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await addQuick(page, 'A', 'B')
  await page.getByRole('button', { name: 'Mark “A” as used' }).click()
  await expect(page.locator('.card-leaving')).toHaveCount(0)
  await expect(card(page, 'A')).toHaveCount(0)
})

for (const [device, size] of [['phone', { width: 375, height: 812 }], ['computer', { width: 1440, height: 900 }]] as const) {
  for (const theme of ['dark', 'light'] as const) {
    test(`6. layout on a ${device}, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize(size)
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
      await seed(page, 40)
      await addFull(page)
      const check = async (name: string) => {
        await page.waitForTimeout(250)
        await page.screenshot({ path: info.outputPath(`${name}.png`) })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0)
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 200)} ${n.any[0]?.message}`).join(' | ')}`), name).toEqual([])
        if (device === 'phone') {
          const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, select, input:not([type=file]):not([type=radio])')]
            .filter((b) => b.checkVisibility() && !b.hasAttribute('data-open') && !b.closest('[inert]'))
            .map((b) => ({ r: b.getBoundingClientRect(), n: b.getAttribute('aria-label') ?? b.textContent }))
            .filter(({ r }) => r.height < 43.5 || r.width < 40).map(({ r, n }) => `${n} ${r.width}x${r.height}`))
          expect(small, `${name} small buttons`).toEqual([])
        }
      }
      const boxes = await page.getByRole('article').evaluateAll((a) => a.map((x) => Math.round(x.getBoundingClientRect().top)))
      expect(boxes.filter((t) => t === boxes[0])).toHaveLength(device === 'phone' ? 2 : 5)
      await check('ready')
      await page.getByRole('button', { name: DETAILS.title, exact: true }).click()
      const panel = (await page.getByRole('dialog').boundingBox())!
      expect(panel.width).toBe(device === 'phone' ? 375 : 480)
      expect(panel.height).toBe(size.height)
      await check('details')
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      await check('edit')
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('button', { name: 'Close' }).click()
      await goTo(page, 'Used')
      await check('used')
      await page.getByRole('button', { name: 'Select', exact: true }).click()
      await page.getByRole('button', { name: 'All', exact: true }).click()
      await check('selecting')
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('button', { name: /^Filter/ }).click()
      await check('filter')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.getByRole('button', { name: 'Settings' }).click()
      await check('settings')
      await page.goto('/#/add')
      await check('add-empty')
    })
  }
}

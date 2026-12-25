import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { addFull, addQuick, card, clipboard, DETAILS, dump, expectCounts, fixture, goTo } from './helpers'

const withoutTimes = (v: any) => ({ ...v, updatedAt: 0 })

test('1. a video and all its details survive a refresh', async ({ page }) => {
  await addFull(page)
  await page.reload()
  await expectCounts(page, 1, 0)
  await page.getByRole('button', { name: DETAILS.title, exact: true }).click()
  const panel = page.getByRole('dialog')
  await expect(panel.locator('[data-field=title]')).toHaveText(DETAILS.title)
  expect(await panel.locator('[data-field=caption]').innerText()).toBe(DETAILS.caption)
  expect(await panel.locator('[data-field=description]').innerText()).toBe(DETAILS.description)
  await expect(panel.locator('[data-field=hashtags]')).toHaveText(DETAILS.tags.join(' '))
  await expect(panel.getByText(DETAILS.notes)).toBeVisible()
  await expect(panel.getByRole('listitem')).toHaveText(['TikTok', 'YouTube'])
  await expect(panel.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByText(/0:03.*Vertical.*360 × 640/)).toBeVisible()
  // The stored video plays, uncropped.
  const video = panel.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0)
  expect(await video.evaluate((v) => getComputedStyle(v).objectFit)).toBe('contain')
  const db = await dump(page)
  const original = [...createHash('sha256').update(readFileSync(fixture('vertical.webm'))).digest()].join()
  expect(Object.values(db.files)).toEqual([original])
  expect(db.drafts).toBe(0)
})

test('2. checking off moves a video from Ready to the top of Used', async ({ page }) => {
  await addQuick(page, 'One', 'Two', 'Three')
  await expectCounts(page, 3, 0)
  for (const title of ['Two', 'One']) {
    await page.getByRole('button', { name: `Mark “${title}” as used` }).click()
    await expect(card(page, title)).toHaveCount(0)
  }
  await expectCounts(page, 1, 2)
  await expect(page.getByRole('article')).toHaveCount(1)
  await goTo(page, 'Used')
  await expect(page.getByRole('article').getByRole('heading')).toHaveText(['One', 'Two'])
  const today = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date())
  await expect(card(page, 'One')).toContainText(`Used on ${today}`)
  await expect(page.getByRole('heading', { level: 2 })).toContainText(new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date()))
  await page.reload()
  await expectCounts(page, 1, 2)
})

test('3. Undo and Move back to Ready keep every detail', async ({ page }) => {
  await addFull(page)
  const before = await dump(page)
  await page.getByRole('button', { name: /^Mark “/ }).click()
  await expect(page.getByText('Moved to Used')).toBeVisible()
  await expectCounts(page, 0, 1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expectCounts(page, 1, 0)
  await expect(card(page, DETAILS.title)).toBeVisible()
  let after = await dump(page)
  expect({ ...after, videos: after.videos.map(withoutTimes) }).toEqual({ ...before, videos: before.videos.map(withoutTimes) })

  await page.getByRole('button', { name: /^Mark “/ }).click()
  await expect(page.getByText("You've used everything. Time to add more.")).toBeVisible()
  await goTo(page, 'Used')
  const usedAt = (await dump(page)).videos[0].usedAt
  expect(usedAt).toBeGreaterThan(0)
  await page.getByRole('button', { name: /back to Ready$/ }).click()
  await expectCounts(page, 1, 0)
  await expect(page.getByText('Nothing used yet')).toBeVisible()
  after = await dump(page)
  expect(after.videos.map(withoutTimes)).toEqual(before.videos.map(withoutTimes))
  // Undoing a move back restores the original used date.
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expectCounts(page, 0, 1)
  await expect.poll(async () => (await dump(page)).videos[0].usedAt).toBe(usedAt)
})

test('the Undo message stays for 6 seconds', async ({ page }) => {
  await addQuick(page, 'One')
  await page.mouse.move(0, 0)
  await page.getByRole('button', { name: /^Mark “/ }).focus()
  await page.keyboard.press('Enter')
  const undo = page.getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  const start = Date.now()
  await expect(undo).toBeHidden({ timeout: 8000 })
  expect(Date.now() - start).toBeGreaterThan(5300)
  expect(Date.now() - start).toBeLessThan(6700)
})

test('4. every Copy button copies exactly the right text', async ({ page }) => {
  await addFull(page)
  await page.getByRole('button', { name: DETAILS.title, exact: true }).click()
  const tags = DETAILS.tags.join(' ')
  for (const [name, text] of [
    ['Copy title', DETAILS.title],
    ['Copy caption', DETAILS.caption],
    ['Copy hashtags', tags],
    ['Copy description', DETAILS.description],
    ['Copy caption + hashtags', `${DETAILS.caption}\n\n${tags}`],
  ]) {
    const button = page.getByRole('button', { name, exact: true })
    await button.click()
    await expect(page.getByText('Copied').last()).toBeVisible()
    expect(await clipboard(page)).toBe(text)
  }
})

test('5. a backup restores all videos and details on an empty device', async ({ page, browser }, info) => {
  await addFull(page)
  await addQuick(page, 'Second', 'Third')
  await page.getByRole('button', { name: 'Mark “Second” as used' }).click()
  await expectCounts(page, 2, 1)
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'New hashtag group' }).click()
  await page.getByLabel('Name').fill('Travel')
  await page.getByRole('dialog').getByRole('combobox').fill('trip sun ')
  await page.getByRole('button', { name: 'Save group' }).click()
  await expect(page.getByText('#trip #sun')).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()])
  expect(download.suggestedFilename()).toMatch(/^clipvault-backup-\d{4}-\d\d-\d\d\.clipvault$/)
  const path = info.outputPath('backup.clipvault')
  await download.saveAs(path)
  await expect(page.getByText(/^Last backup: \w/)).toBeVisible()
  const before = await dump(page)

  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await other.goto('http://localhost:4173/#/settings')
  await other.getByTestId('backup-input').setInputFiles(path)
  await other.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(other.getByText('3 videos added')).toBeVisible()
  await expectCounts(other, 2, 1)
  expect(await dump(other)).toEqual(before)

  // Importing over an existing library: keep mine, then take the backup's.
  await other.goto('http://localhost:4173/#/ready')
  await other.getByRole('button', { name: 'Mark “Third” as used' }).click()
  await expectCounts(other, 1, 2)
  await other.goto('http://localhost:4173/#/settings')
  await other.getByTestId('backup-input').setInputFiles(path)
  await other.getByRole('button', { name: 'Keep everything as it is now' }).click()
  await expect(other.getByText(/3 already here/)).toBeVisible()
  await expectCounts(other, 1, 2)
  await other.getByTestId('backup-input').setInputFiles(path)
  await other.getByRole('button', { name: 'Use the backup for all of them' }).click()
  await expect(other.getByText(/3 replaced/)).toBeVisible()
  await expectCounts(other, 2, 1)
  const strip = (d: typeof before) => ({ ...d, videos: d.videos.map((v) => ({ ...v, thumbVersion: 0 })) })
  expect(strip(await dump(other))).toEqual(strip(before))

  await other.getByTestId('backup-input').setInputFiles(fixture('vertical.webm'))
  await expect(other.getByText(/doesn't look like a complete ClipVault backup/)).toBeVisible()
  await other.context().close()
})

import { expect, test } from '@playwright/test'
import { addFull, addQuick, card, DETAILS, dump, expectCounts, fixture, pickFiles, save } from './helpers'

test('hashtags: separators, paste, removal, suggestions and groups', async ({ page }) => {
  await addFull(page)
  await page.goto('/#/add')
  await pickFiles(page, 'square.webm')
  await page.getByLabel(/^Title/).fill('Tags')
  const input = page.getByRole('combobox', { name: 'Hashtags' })
  const chips = page.getByRole('button', { name: /^Remove #/ })
  const names = async () => (await chips.evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')!.slice(7)))).join(' ')
  await input.pressSequentially('one two,#three')
  await input.press('Enter')
  expect(await names()).toBe('#one #two #three')
  await page.evaluate(() => navigator.clipboard.writeText('#four #five\n#ONE six,seven'))
  await input.press('ControlOrMeta+v')
  expect(await names()).toBe('#one #two #three #four #five #six #seven')
  await page.getByRole('button', { name: 'Remove #four' }).click()
  await input.press('Backspace')
  expect(await names()).toBe('#one #two #three #five #six')
  await input.pressSequentially('lis')
  await page.getByRole('option', { name: '#lisbon' }).click()
  await input.pressSequentially('run')
  await input.press('ArrowDown')
  await input.press('Enter')
  expect(await names()).toBe('#one #two #three #five #six #lisbon #running')

  await page.getByRole('button', { name: 'Save these as a group' }).click()
  await page.getByLabel('Name').fill('Fitness')
  await page.getByRole('button', { name: 'Save group' }).click()
  await save(page)
  await page.goto('/#/add')
  await pickFiles(page, 'square.webm')
  await page.getByLabel(/^Title/).fill('Grouped')
  await page.getByRole('button', { name: /Add hashtag group Fitness/ }).click()
  expect(await names()).toBe('#one #two #three #five #six #lisbon #running')
})

test('live character counts and required title', async ({ page }) => {
  await page.goto('/#/add')
  await pickFiles(page, 'square.webm')
  await page.getByLabel('Caption', { exact: true }).fill('Hi 👨‍👩‍👧')
  await expect(page.getByText('4 characters')).toBeVisible()
  await page.getByLabel(/^Title/).fill('')
  await page.getByRole('button', { name: 'Save video' }).click()
  await expect(page.getByText('Add a title to save this video.')).toBeVisible()
  await expect(page.getByLabel(/^Title/)).toBeFocused()
})

test('choosing a different frame changes the thumbnail', async ({ page }) => {
  await page.goto('/#/add')
  await pickFiles(page, 'two-colours.webm')
  await page.getByLabel(/^Title/).fill('Colours')
  const thumb = page.getByAltText('Current thumbnail')
  const colour = () => thumb.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const x = c.getContext('2d')!
    x.drawImage(img, 0, 0, 1, 1)
    const [r, , b] = x.getImageData(0, 0, 1, 1).data
    return r > b ? 'red' : 'blue'
  })
  expect(await colour()).toBe('red')
  const pick = async (value: string) => {
    await page.getByRole('button', { name: 'Change thumbnail' }).click()
    await page.getByRole('slider').fill(value)
    await page.getByRole('button', { name: 'Use this frame' }).click()
    await expect(page.getByRole('slider')).toBeHidden()
  }
  await pick('3')
  expect(await colour()).toBe('blue')
  await save(page)
  // And again on a saved video.
  await page.getByRole('button', { name: 'Colours', exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Change thumbnail' })).toBeEnabled()
  await pick('0.6')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Changes saved')).toBeVisible()
  expect(await card(page, 'Colours').locator('img').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const c = document.createElement('canvas')
    const x = c.getContext('2d')!
    x.drawImage(img, 0, 0, 1, 1)
    const [r, , b] = x.getImageData(0, 0, 1, 1).data
    return r > b
  })).toBe(true)
})

test('warns before leaving with unsaved changes', async ({ page }) => {
  await addFull(page)
  await page.getByRole('button', { name: DETAILS.title, exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel(/^Title/).fill('Changed')
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByLabel(/^Title/)).toHaveValue('Changed')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.locator('[data-field=title]')).toHaveText(DETAILS.title)
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Ready', level: 1 })).toBeVisible()
  let warned = false
  page.on('dialog', (d) => ((warned = d.type() === 'beforeunload'), void d.accept()))
  await page.getByRole('button', { name: DETAILS.title, exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel(/^Title/).fill('Changed again')
  await page.reload()
  expect(warned).toBe(true)
})

test('an unfinished video comes back after the app closes', async ({ page }) => {
  await page.goto('/#/add')
  await pickFiles(page, 'vertical.webm')
  await page.getByLabel(/^Title/).fill('Half done')
  await page.getByLabel('Caption', { exact: true }).fill('Do not lose me')
  await expect(page.getByRole('button', { name: 'Save video' })).toBeEnabled()
  await page.waitForTimeout(500)
  page.on('dialog', (d) => void d.accept())
  await page.reload()
  await page.goto('/#/ready')
  await page.getByRole('button', { name: 'Leave' }).or(page.getByRole('button', { name: 'Finish later' })).click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Continue adding' }).click()
  await expect(page.getByLabel('Caption', { exact: true })).toHaveValue('Do not lose me')
  await save(page)
  await expect(card(page, 'Half done')).toBeVisible()
  expect((await dump(page)).fileIds).toHaveLength(1)
})

test('discarding leaves nothing behind', async ({ page }) => {
  await page.goto('/#/add')
  await pickFiles(page, 'vertical.webm', 'square.webm')
  await page.getByRole('button', { name: 'Remove this video' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Video \d/ })).toHaveCount(1)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Discard video' }).click()
  await expect(page.getByRole('button', { name: 'Add your first video' })).toBeVisible()
  await expect.poll(async () => { const d = await dump(page); return d.drafts + d.fileIds.length }).toBe(0)
})

test('explains unsupported and unplayable files, and keeps the rest', async ({ page }) => {
  await page.goto('/#/add')
  await page.getByTestId('file-input').setInputFiles([
    { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') },
    { name: 'old holiday.avi', mimeType: 'video/x-msvideo', buffer: Buffer.alloc(5000, 1) },
  ])
  await expect(page.getByText(/“notes.pdf” isn't a video/)).toBeVisible()
  await expect(page.getByText(/This browser can't play this type of video/)).toBeVisible()
  await expect(page.getByLabel(/^Title/)).toHaveValue('old holiday')
  await save(page)
  await expect(card(page, 'old holiday')).toContainText('No preview')
  await page.getByRole('button', { name: 'old holiday', exact: true }).click()
  await expect(page.getByRole('dialog').getByText(/can't play this type of video/)).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download video' }).first().click()])
  expect(download.suggestedFilename()).toBe('old holiday.avi')
})

test('storage full: explains, keeps typing, and retry works', async ({ page }) => {
  await page.goto('/#/add')
  const cdp = await page.context().newCDPSession(page)
  const origin = 'http://localhost:4173'
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1_500_000 })
  await page.getByTestId('file-input').setInputFiles([{ name: 'big one.avi', mimeType: 'video/x-msvideo', buffer: Buffer.alloc(6_000_000, 1) }])
  await expect(page.getByText(/run out of space for ClipVault/)).toBeVisible()
  await page.getByLabel('Caption', { exact: true }).fill('Still here')
  await cdp.send('Storage.overrideQuotaForOrigin', { origin })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Save video' })).toBeEnabled()
  await expect(page.getByLabel('Caption', { exact: true })).toHaveValue('Still here')
  await save(page)
  await expectCounts(page, 1, 0)
})

test('storage full: a video that will not fit is caught before copying', async ({ page }) => {
  await page.addInitScript(() => { navigator.storage.estimate = async () => ({ quota: 20_000, usage: 5_000 }) })
  await page.goto('/#/add')
  await pickFiles(page, 'vertical.webm')
  await expect(page.getByText(/This needs 30 KB, and about 15 KB is free/)).toBeVisible()
})

test('deleting asks first and removes the file too', async ({ page }) => {
  await addQuick(page, 'Keep', 'Remove me')
  await page.getByRole('button', { name: 'Remove me', exact: true }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expectCounts(page, 2, 0)
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete video' }).click()
  await expectCounts(page, 1, 0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const db = await dump(page)
  expect(db.fileIds).toEqual([db.videos[0].id])
})

test('dropping files anywhere starts adding them', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Add your first video' })).toBeVisible()
  const { readFileSync } = await import('node:fs')
  const data = await page.evaluateHandle((bytes) => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array(bytes)], 'dropped clip.webm', { type: 'video/webm' }))
    return dt
  }, [...readFileSync(fixture('square.webm'))])
  await page.dispatchEvent('body', 'drop', { dataTransfer: data })
  await expect(page.getByLabel(/^Title/)).toHaveValue('dropped clip')
  await save(page)
})

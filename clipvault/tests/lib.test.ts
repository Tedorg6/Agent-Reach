import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { filterVideos, defaultView, sortVideos } from '../src/lib/filter'
import { formatBytes, formatDuration, safeFileName, titleFromFileName } from '../src/lib/format'
import { captionWithTags, hasSeparator, mergeTags, parseTags, suggestTags } from '../src/lib/hashtags'
import { emptyDetails, type VideoRecord } from '../src/lib/types'
import { buildZip, crc32, readZip } from '../src/lib/zip'

describe('hashtags', () => {
  it('splits pasted blocks, adds #, removes duplicates', () => {
    expect(parseTags('#travel #Travel, food\n#a#b  ;c')).toEqual(['#travel', '#food', '#a', '#b', '#c'])
    expect(mergeTags(['#One'], ['one', '##two', '#', ''])).toEqual(['#One', '#two'])
  })
  it('keeps accents, other scripts, underscores and emoji, drops punctuation', () => {
    expect(parseTags("café 旅行 day_1 🔥 how-to it's")).toEqual(['#café', '#旅行', '#day_1', '#🔥', '#howto', '#its'])
  })
  it('knows when typing has finished a tag', () => {
    expect(hasSeparator('#fit')).toBe(false)
    expect(hasSeparator('fit ')).toBe(true)
    expect(hasSeparator('#a#')).toBe(true)
  })
  it('suggests unused known tags, best matches first', () => {
    expect(suggestTags('tr', ['#extra', '#travel', '#trip'], ['#Trip'])).toEqual(['#travel', '#extra'])
  })
  it('joins caption and tags with one blank line, and leaves no gap when one is empty', () => {
    expect(captionWithTags('Hi', ['#a', '#b'])).toBe('Hi\n\n#a #b')
    expect(captionWithTags('Hi', [])).toBe('Hi')
    expect(captionWithTags('', ['#a'])).toBe('#a')
  })
})

describe('format', () => {
  it('formats', () => {
    expect([formatDuration(5.4), formatDuration(65), formatDuration(3661)]).toEqual(['0:05', '1:05', '1:01:01'])
    expect([formatBytes(999), formatBytes(1500), formatBytes(999_999), formatBytes(25e9)]).toEqual(['999 B', '1.5 KB', '1 MB', '25 GB'])
    expect(safeFileName('a/b: c?', 'X.MOV')).toBe('a b c.mov')
  })
  it('only suggests titles from meaningful file names', () => {
    expect(['IMG_1234.MOV', 'VID_20240101_120000.mp4', 'PXL_2024.mp4', '5F3A-99.mp4'].map(titleFromFileName)).toEqual(['', '', '', ''])
    expect(titleFromFileName('morning_run in Lisbon.mp4')).toBe('morning run in Lisbon')
  })
})

const video = (id: string, over: Partial<VideoRecord> = {}): VideoRecord => ({
  ...emptyDetails(), id, title: id, status: 'ready', addedAt: 1, usedAt: null, updatedAt: 1, fileName: '', mimeType: '', size: 1, meta: null, thumbVersion: 1, ...over,
})

describe('finding videos', () => {
  const list = [
    video('Café tour', { notes: 'needs music', platforms: ['tiktok'], hashtags: ['#Food'] }),
    video('Clip 10', { favorite: true, meta: { duration: 9, width: 1, height: 2, orientation: 'vertical' } }),
    video('Clip 2', { platforms: ['youtube'], meta: { duration: 3, width: 2, height: 1, orientation: 'horizontal' } }),
  ]
  const find = (patch: object) => filterVideos(list, { ...defaultView('newest'), ...patch }).map((v) => v.id)
  it('searches every field, ignoring case and accents', () => {
    expect(find({ search: 'cafe MUSIC' })).toEqual(['Café tour'])
    expect(find({ search: '#food' })).toEqual(['Café tour'])
  })
  it('filters', () => {
    expect(find({ platforms: ['tiktok', 'youtube'] })).toEqual(['Café tour', 'Clip 2'])
    expect(find({ hashtags: ['#food'] })).toEqual(['Café tour'])
    expect(find({ orientations: ['vertical'], favorites: true })).toEqual(['Clip 10'])
  })
  it('sorts', () => {
    expect(sortVideos(list, 'title').map((v) => v.id)).toEqual(['Café tour', 'Clip 2', 'Clip 10'])
    expect(sortVideos(list, 'shortest').map((v) => v.id)).toEqual(['Clip 2', 'Clip 10', 'Café tour'])
    expect(sortVideos(list, 'longest').map((v) => v.id)).toEqual(['Clip 10', 'Clip 2', 'Café tour'])
  })
})

describe('zip', () => {
  const files = [
    { name: 'clipvault.json', blob: new Blob(['{"é":1}']) },
    { name: 'videos/Été 🎬.mp4', blob: new Blob([new Uint8Array(100_000).map((_, i) => i * 7)]) },
    { name: 'empty', blob: new Blob([]) },
  ]
  it('matches the standard checksum', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  // The second run forces the over-4 GB format onto small files.
  it.each([['normal', undefined], ['over 4 GB format', 1]])('round-trips and opens in other zip tools: %s', async (_, zip64From) => {
    const zip = await buildZip(files, { zip64From })
    const entries = await readZip(zip)
    for (const f of files) {
      const entry = entries.get(f.name)!
      expect(Buffer.from(await (await entry.open()).arrayBuffer()).equals(Buffer.from(await f.blob.arrayBuffer()))).toBe(true)
    }
    const path = join(mkdtempSync(join(tmpdir(), 'clipvault-')), 'test.zip')
    writeFileSync(path, Buffer.from(await zip.arrayBuffer()))
    const names = execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; sys.stdout.buffer.write("|".join(z.namelist()).encode())', path])
    expect(names.toString()).toBe(files.map((f) => f.name).join('|'))
  })
  it('explains damaged files', async () => {
    const zip = await buildZip(files)
    await expect(readZip(zip.slice(0, zip.size - 40))).rejects.toThrow(/damaged/)
    await expect(readZip(new Blob(['hello']))).rejects.toThrow(/damaged/)
  })
})

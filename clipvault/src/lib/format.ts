export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1000
  let unit = 0
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  return `${value < 10 ? value.toFixed(1).replace(/\.0$/, '') : Math.round(value)} ${units[unit]}`
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

export const formatDate = (time: number) => dateFormat.format(time)
export const formatMonth = (time: number) => monthFormat.format(time)

export function monthKey(time: number): string {
  const d = new Date(time)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Local calendar date for file names, e.g. 2026-03-09. */
export function fileDate(time: number): string {
  return `${monthKey(time)}-${String(new Date(time).getDate()).padStart(2, '0')}`
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function fileExtension(fileName: string): string {
  return /\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1].toLowerCase() ?? ''
}

export function safeFileName(title: string, original: string): string {
  const base =
    title
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 80)
      .trim() || 'video'
  return `${base}.${fileExtension(original) || 'mp4'}`
}

/** A starting title from the file name, or nothing if it is only a camera's numbering. */
export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const cameraName = /^(img|vid|mov|pxl|dsc|dji|gopr|gh|gx|mvi|video|screen ?recording|rpreplay|trim|copy)?[\s\d\-.:()a-f]*$/i
  return cameraName.test(base) ? '' : base
}

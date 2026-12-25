export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers, or pages not served over HTTPS.
    const area = document.createElement('textarea')
    area.value = text
    area.style.cssText = 'position:fixed;opacity:0'
    // Inside an open dialog everything else is inert, so the helper must live there too.
    const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
    const focused = document.activeElement as HTMLElement | null
    host.append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    focused?.focus()
    return ok
  }
}

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Saves a file. On iPhone and iPad this opens the share sheet, which offers Save Video and Save to Files. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  if (isIOS()) {
    const file = new File([blob], name, { type: blob.type })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000)
}

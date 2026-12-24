import { createStore } from './create-store'

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
}

let saved: InstallPrompt | null = null
export const canInstall = createStore({ ready: false })

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  saved = event as InstallPrompt
  canInstall.set({ ready: true })
})
addEventListener('appinstalled', () => canInstall.set({ ready: false }))

export async function install() {
  await saved?.prompt()
  saved = null
  canInstall.set({ ready: false })
}

import '@fontsource-variable/bricolage-grotesque/wght.css'
import '@fontsource-variable/inter/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { loadDrafts, syncDrafts } from './state/drafts'
import './state/install'
import { applyTheme, loadLibrary } from './state/library'
import { storage } from './storage'
import './styles.css'

registerSW()
matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme)
storage.onExternalChange(() => {
  void loadLibrary()
  void syncDrafts().catch(() => {})
})

void loadLibrary().then(async () => {
  await loadDrafts()
  await storage.cleanUp()
}).catch(() => {})
void storage.requestPersistence().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

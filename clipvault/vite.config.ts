import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the built app can be hosted at a domain root or in a subfolder.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // A new version waits until the app is next opened. It never reloads the page mid-edit.
      registerType: 'prompt',
      includeAssets: ['icons/*'],
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,svg,png}'] },
      manifest: {
        name: 'ClipVault',
        short_name: 'ClipVault',
        description: 'Your private library of videos ready to post.',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#141210',
        theme_color: '#141210',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
})

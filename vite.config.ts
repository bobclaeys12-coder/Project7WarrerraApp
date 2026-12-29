import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Must match the GitHub repository name, or paths break on GitHub Pages.
const BASE = '/Project7WarrerraApp/'

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: BASE,
        name: 'Warera loot tracker',
        short_name: 'Loot tracker',
        description: 'Which battle loot you are on track to get, and what the next tier needs.',
        lang: 'en',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#12161c',
        theme_color: '#12161c',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png}'],
        cleanupOutdatedCaches: true,
        // Game data is never cached here: old numbers must not look fresh.
        runtimeCaching: [],
      },
    }),
  ],
  server: { port: 5174, strictPort: true, host: true },
  preview: { port: 4174, host: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})

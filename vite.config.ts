import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { demoPath, destinations } from './apps/fasting/src/routes'

const workspace = fileURLToPath(new URL('.', import.meta.url))
const shellPaths = [...destinations.map(({ href }) => href), demoPath]

export default defineConfig({
  root: resolve(workspace, 'apps/fasting'),
  server: { fs: { allow: [workspace] } },
  build: { outDir: resolve(workspace, 'dist'), emptyOutDir: true },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      injectRegister: false,
      registerType: 'prompt',
      manifest: {
        id: '/',
        name: 'Ritmo',
        short_name: 'Ritmo',
        lang: 'es-CO',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#F7F5EF',
        background_color: '#F7F5EF',
        icons: [
          { src: '/icons/ritmo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/ritmo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/ritmo-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,css,js,woff2,png,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackAllowlist: shellPaths.map(
          (path) => new RegExp('^' + path + (path === '/' ? '' : '/?') + '(?:\\?|$)'),
        ),
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
      },
    }),
  ],
})

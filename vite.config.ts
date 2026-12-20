import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const workspace = fileURLToPath(new URL('.', import.meta.url))

const base = process.env.RITMO_PAGES === '1' ? '/Fasting/' : '/'

export default defineConfig({
  base,
  root: resolve(workspace, 'apps/fasting'),
  server: { fs: { allow: [workspace] } },
  build: { outDir: resolve(workspace, 'dist'), emptyOutDir: true },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      injectRegister: false,
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      manifest: {
        id: base,
        name: 'Ritmo',
        short_name: 'Ritmo',
        lang: 'es-CO',
        display: 'standalone',
        start_url: base,
        scope: base,
        theme_color: '#F7F5EF',
        background_color: '#F7F5EF',
        icons: [
          { src: 'icons/ritmo-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/ritmo-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/ritmo-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['index.html', 'assets/*.{css,js,woff2}', 'icons/*.png', 'manifest.webmanifest'],
      },
    }),
  ],
})

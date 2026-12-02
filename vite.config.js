import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        importScripts: ['push-sw.js'],
        // Static pages and Android verification files must not be replaced by the app shell.
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//, /\.html$/],
      },
      includeAssets: ['favicon.svg', 'sampa-electro.png', 'sampa-android-final.png', 'logo.png', 'legal.css', 'push-sw.js'],
      manifest: {
        id: '/',
        name: 'Dudukan – Mon budget au quotidien',
        short_name: 'Dudukan',
        description: "Notez vos dépenses en quelques secondes et sachez chaque jour combien vous pouvez encore dépenser.",
        lang: 'fr',
        dir: 'ltr',
        theme_color: '#FFFFFF',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: '/?source=pwa',
        scope: '/',
        orientation: 'portrait',
        categories: ['finance', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          {
            name: 'Ajouter une dépense',
            short_name: 'Dépense',
            url: '/?action=add',
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
          }
        ]
      }
    })
  ]
})

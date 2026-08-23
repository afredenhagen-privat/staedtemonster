import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // GitHub Pages liefert unter /staedtemonster/ aus, lokal unter /
  base: process.env.DEPLOY_TARGET === 'gh-pages' ? '/staedtemonster/' : '/',
  // PORT beachten, damit sich der Entwicklungsserver einen freien Port zuweisen laesst.
  server: { port: Number(process.env.PORT) || 5173 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Kein includeAssets: die globPatterns unten fassen svg und png schon,
      // sonst stehen Favicon und Icons doppelt im Precache-Manifest.
      manifest: {
        name: 'Städtemonster',
        short_name: 'Städtemonster',
        description: 'Errate die Stadt anhand ihres Platzes auf der Landkarte.',
        theme_color: '#0d1a18',
        background_color: '#0d1a18',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Spielkern-Daten kommen fest mit ins Precache: damit ist das Spiel offline spielbar.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'data/{baum,staedte,suche,meta,weltkarte}.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            /*
             * Steckbriefe, Gebietstexte, Bildnachweise und die feinen
             * Kartenumrisse: erst bei Bedarf, danach dauerhaft.
             *
             * Die Adresse traegt den Inhaltsstempel aus meta.json als ?v=, deshalb
             * muss das Muster die Abfrage mitfassen. Neue Daten heissen neue
             * Adresse, ein alter Eintrag kann sie nicht beantworten. maxEntries
             * haelt eine Generation vor und raeumt aeltere weg.
             */
            urlPattern: /\/data\/(steckbriefe|gebiete)\.[a-z]{2}\.json(\?|$)|\/data\/(bilder|weltkarte-detail)\.json(\?|$)/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'staedtemonster-texte',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // Stadtbilder liegen bewusst nicht im Bundle. Einmal gesehen heisst aber
            // dauerhaft im Cache, damit alte Runden auch offline ihr Foto behalten.
            urlPattern: /^https:\/\/(commons\.wikimedia\.org|upload\.wikimedia\.org)\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'staedtemonster-bilder',
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})

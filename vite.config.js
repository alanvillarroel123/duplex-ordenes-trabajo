import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo.webp', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Duplex · Órdenes de trabajo',
        short_name: 'Duplex OT',
        description: 'Órdenes de trabajo de Duplex Telecomunicaciones',
        lang: 'es',
        theme_color: '#18284b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
        ]
      },
      workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,png,webp,svg}'] }
    })
  ]
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'To Market Together · 같이 장보러 가요',
        short_name: 'To Market Together',
        description: '부산 고지대 어르신을 집 앞에서 모시고 이웃과 함께 시장에 다녀오는 장보기 동행 서비스',
        lang: 'ko',
        start_url: '/',
        display: 'standalone',
        background_color: '#fffaf0',
        theme_color: '#d9480f',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,png,svg,json,mp3,jpg,woff2}'], maximumFileSizeToCacheInBytes: 3 * 1024 * 1024 },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true },
})

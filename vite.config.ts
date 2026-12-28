import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const name = loadEnv(mode, import.meta.dirname).VITE_APP_NAME!;
  return {
    // Relative addresses, so the app works under any folder of a site.
    base: './',
    worker: { format: 'es' as const },
    // Prepared up front; found halfway through the first ticket, it would reload the page.
    optimizeDeps: { include: ['onnxruntime-web/wasm'] },
    build: { target: 'es2023', chunkSizeWarningLimit: 700 },
    plugins: [
      react(),
      mode !== 'preview' &&
        VitePWA({
          registerType: 'prompt',
          injectRegister: false,
          manifest: {
            name,
            short_name: name,
            description: '내가 본 영화를 포스터 달력으로 모으는 기록장',
            lang: 'ko',
            start_url: './',
            scope: './',
            display: 'standalone',
            background_color: '#f2f2f7',
            theme_color: '#ffffff',
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
            // Puts the app in the phone's share menu for pictures, once it is on the home screen.
            share_target: {
              action: './share',
              method: 'POST',
              enctype: 'multipart/form-data',
              params: { files: [{ name: 'ticket', accept: ['image/*', '.jpg', '.jpeg', '.png', '.webp'] }] },
            },
          },
          workbox: {
            importScripts: ['share.js'],
            globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
            // The recognizer is large and fetched on first use; the worker caches it itself.
            globIgnores: ['ocr/**', '**/ort-*', '**/ocr.worker-*', 'share.js'],
            maximumFileSizeToCacheInBytes: 3_000_000,
            cleanupOutdatedCaches: true,
            // Opened as pages of their own, not as part of the app.
            navigateFallbackDenylist: [/\.txt$/],
            runtimeCaching: [
              {
                urlPattern: /^https:\/\/image\.tmdb\.org\/t\/p\//,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'posters',
                  expiration: { maxEntries: 3000, purgeOnQuotaError: true },
                  cacheableResponse: { statuses: [200] },
                },
              },
              {
                urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/ocr\.worker-/.test(url.pathname),
                handler: 'CacheFirst',
                options: { cacheName: 'ocr-worker', expiration: { maxEntries: 2 } },
              },
            ],
          },
        }),
    ],
  };
});

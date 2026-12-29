import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      manifest: {
        name: 'MoonSurvival – Lunar 3D Sandbox',
        short_name: 'MoonSurvival',
        description: '3D lunar survival and sandbox game – 100% offline playable PWA.',
        lang: 'de',
        theme_color: '#05070a',
        background_color: '#05070a',
        display: 'standalone',
        orientation: 'landscape',
        scope: './',
        start_url: './',
        categories: ['games', 'entertainment'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precache all app shell, code chunks, local WASM decoders, textures, models, and audio
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,svg,wasm,woff2,glb,ktx2,ogg,mp3}'],
        // HavokPhysics.wasm (~2.1 MB) exceeds Workbox's default 2 MiB limit
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  optimizeDeps: {
    // Prevent Vite pre-bundler from mangling Havok's WASM fetch path
    exclude: ['@babylonjs/havok'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@babylonjs/core')) return 'babylon-core';
          if (id.includes('@babylonjs/havok')) return 'babylon-havok';
          if (id.includes('@babylonjs/loaders')) return 'babylon-loaders';
          if (id.includes('preact') || id.includes('zustand')) return 'ui-vendor';
          return undefined;
        },
      },
    },
  },
});

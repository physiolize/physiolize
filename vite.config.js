import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.VITE_BASE || '/';
  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'fonts/*.woff2', 'brand/*.svg'],
        manifest: {
          name: 'Physiolize',
          short_name: 'Physiolize',
          description: 'Clinic management for physiotherapy clinics',
          lang: 'ar',
          dir: 'rtl',
          theme_color: '#0B3954',
          background_color: '#FFFFFA',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            { src: 'brand/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // The app shell and every screen are cached so the app opens with no internet.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          // The 3D body is large and only some people open it: kept on the device after its first use, never before.
          globIgnores: ['**/Body3D-*.js', 'anatomy/**'],
          navigateFallback: `${base}index.html`,
          // Never cache API traffic in the service worker: the app keeps its own copy in IndexedDB and clears it on sign-out.
          navigateFallbackDenylist: [/^\/auth/, /^\/rest/],
          runtimeCaching: [{ urlPattern: ({ url, sameOrigin }) => sameOrigin && (/\/anatomy\/body(-f)?\./.test(url.pathname) || /\/Body3D-[^/]+\.js$/.test(url.pathname)), handler: 'CacheFirst', options: { cacheName: 'anatomy', expiration: { maxEntries: 8 } } }],
        },
      }),
    ],
    build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 900 },
  };
});

import { resolve } from 'node:path'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'

const backend = 'http://localhost:5174'

function logoUrl(mode: string) {
  const { VITE_SITE_URL, CF_PAGES_URL, VERCEL_PROJECT_PRODUCTION_URL } = loadEnv(
    mode, process.cwd(), ['VITE_SITE_URL', 'CF_PAGES_URL', 'VERCEL_PROJECT_PRODUCTION_URL'],
  )
  const siteUrl = VITE_SITE_URL || CF_PAGES_URL ||
    (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`)
  return siteUrl ? new URL('/sr-logo.png', siteUrl).href : '/sr-logo.png'
}

export default defineConfig(({ mode }) => ({
  define: {
    'import.meta.env.TEST_ROUTE': loadEnv(mode, resolve(import.meta.dirname, '..'), 'test').test === 'true',
    'import.meta.env.VITE_OG_IMAGE': JSON.stringify(logoUrl(mode)),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, request) => {
            // Forward only same-origin browser writes as local Worker requests.
            if (request.headers.origin === 'http://' + request.headers.host) {
              outgoing.setHeader('Origin', backend)
            }
          })
        },
      },
    },
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
}))

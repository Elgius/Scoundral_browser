import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  publicDir: command === 'build' ? '../Frontend/dist' : false,
  plugins: [cloudflare()],
  build: {
    minify: true
  }
}))

import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'backend',
    compatibilityDate: '2026-12-17',
    entrypoint,
    env: {
      NEON_DB: bindings.secret(),
    }
  }
})

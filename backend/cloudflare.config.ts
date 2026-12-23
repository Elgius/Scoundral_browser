import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

const perMinute = (namespace: string, limit: number) =>
  bindings.rateLimit({ namespace, simple: { limit, period: 60 } })

export default defineConfig({
  worker: {
    name: 'scoundral',
    compatibilityDate: '2026-12-17',
    entrypoint,
    assets: {
      runWorkerFirst: ['/api', '/api/*'],
      notFoundHandling: 'single-page-application',
    },
    env: {
      NEON_DB: bindings.secret(),
      API_LIMIT: perMinute('73101', 300),
      SESSION_LIMIT: perMinute('73102', 10),
      START_IP_LIMIT: perMinute('73103', 30),
      START_LIMIT: perMinute('73104', 10),
      READ_LIMIT: perMinute('73105', 60),
      ACTION_LIMIT: perMinute('73106', 120),
    }
  }
})

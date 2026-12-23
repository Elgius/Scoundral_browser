import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { api, type ApiEnv } from './api'
import { createDb } from './db'

const app = new Hono<ApiEnv>()

app.get('/', c => c.text('Hello Hono!'))

app.use('/api/*', bodyLimit({ maxSize: 1024 }), async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  const origin = c.req.header('Origin')
  if (c.req.method === 'POST' && origin && origin !== new URL(c.req.url).origin) {
    return c.json({ error: 'INVALID_ORIGIN' }, 403)
  }
  const db = createDb(c.env)
  try {
    await db.$transaction(async tx => {
      c.set('tx', tx)
      await next()
      // Hono handles route exceptions internally. Roll back any partial writes.
      if (c.error) throw c.error
    }, { timeout: 15000 })
  } finally {
    await db.$disconnect()
  }
})

app.route('/api', api)

export default app

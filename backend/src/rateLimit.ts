import { getCookie } from 'hono/cookie'
import type { Context } from 'hono'
import type { ApiEnv } from './api'

export const guestCookie = 'scoudral_guest'
export const isToken = (value?: string): value is string => !!value && /^[a-f0-9]{64}$/.test(value)

export async function digest(token: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}

export function limited(bucket: string, seconds = 60) {
  console.warn('Rate limit reached', { bucket })
  return Response.json({ error: 'RATE_LIMITED', retryAfter: seconds }, {
    status: 429, headers: { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' },
  })
}

export function clientKey(c: Context) {
  return 'ip:' + (c.req.header('CF-Connecting-IP') || 'local')
}

// No database lookup or raw session token in the limiter keys.
export async function checkLimits(c: Context<ApiEnv>) {
  const { env, req } = c
  const ip = clientKey(c)
  if (!(await env.API_LIMIT.limit({ key: ip })).success) return limited('api')
  const token = getCookie(c, guestCookie)
  const guest = isToken(token) ? 'guest:' + await digest(token) : null
  const key = guest ?? ip
  const post = req.method === 'POST'
  const session = post && req.path === '/api/session'
  const start = post && (req.path === '/api/games' || req.path === '/api/games/tutorial')
  if (session || (start && !guest)) {
    if (!(await env.SESSION_LIMIT.limit({ key: ip })).success) return limited('session')
  }
  if (start) {
    if (!(await env.START_IP_LIMIT.limit({ key: ip })).success) return limited('start-ip')
    if (guest && !(await env.START_LIMIT.limit({ key: guest })).success) return limited('start')
  } else if (post && req.path.endsWith('/actions')) {
    if (!(await env.ACTION_LIMIT.limit({ key })).success) return limited('action')
    if (!guest) return c.json({ error: 'GAME_NOT_FOUND' }, 404)
  } else if (!session) {
    if (!(await env.READ_LIMIT.limit({ key })).success) return limited('read')
    if (!guest && req.method === 'GET') {
      return req.path === '/api/games/active' ? c.json({ game: null }) : c.json({ error: 'GAME_NOT_FOUND' }, 404)
    }
  }
}

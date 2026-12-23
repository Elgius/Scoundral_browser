import { HTTPException } from 'hono/http-exception'
import { clientKey, digest, guestCookie, isToken, limited } from './rateLimit'
import type { Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Prisma } from './generated/prisma/client'

const lifetime = 90 * 86400
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')

export async function session(c: Context, db: Prisma.TransactionClient, create: boolean) {
  let token = getCookie(c, guestCookie)
  let player
  if (isToken(token)) {
    // Updating the player first serializes competing starts for this guest.
    const [existing] = await db.player.updateManyAndReturn({
      where: { sessionHash: await digest(token), lastSeenAt: { gt: new Date(Date.now() - lifetime * 1000) } },
      data: { lastSeenAt: new Date() }, select: { id: true },
    })
    // A forged or expired cookie must not bypass the anonymous allocation budget.
    if (!existing && create && c.req.path !== '/api/session' &&
        !(await c.env.SESSION_LIMIT.limit({ key: clientKey(c) })).success) {
      throw new HTTPException(429, { res: limited('session') })
    }
    player = existing
  }
  if (!player || !token) {
    if (!create) return null
    token = hex(crypto.getRandomValues(new Uint8Array(32)))
    player = await db.player.create({ data: { sessionHash: await digest(token) }, select: { id: true } })
  }
  setCookie(c, guestCookie, token, {
    httpOnly: true, sameSite: 'Lax', secure: new URL(c.req.url).protocol === 'https:',
    path: '/api', maxAge: lifetime,
  })
  return player.id
}

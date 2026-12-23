import type { Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Prisma } from './generated/prisma/client'

const lifetime = 90 * 86400
const cookie = 'scoudral_guest'
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')

async function digest(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
}

export async function session(c: Context, db: Prisma.TransactionClient, create: boolean) {
  let token = getCookie(c, cookie)
  let player
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    // Updating the player first serializes competing starts for this guest.
    const [existing] = await db.player.updateManyAndReturn({
      where: { sessionHash: await digest(token), lastSeenAt: { gt: new Date(Date.now() - lifetime * 1000) } },
      data: { lastSeenAt: new Date() }, select: { id: true },
    })
    player = existing
  }
  if (!player || !token) {
    if (!create) return null
    token = hex(crypto.getRandomValues(new Uint8Array(32)))
    player = await db.player.create({ data: { sessionHash: await digest(token) }, select: { id: true } })
  }
  setCookie(c, cookie, token, {
    httpOnly: true, sameSite: 'Lax', secure: new URL(c.req.url).protocol === 'https:',
    path: '/api', maxAge: lifetime,
  })
  return player.id
}

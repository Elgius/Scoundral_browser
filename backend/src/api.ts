import { limited } from './rateLimit'
import { finished, lessonVersion, practice, publicTutorial, teach } from './tutorial'
import { parseCheckpoint, resolve } from './actions'
import { Hono } from 'hono'
import type { Game, Prisma } from './generated/prisma/client'
import { stockShop } from '../../Frontend/src/cards/economy.ts'
import { opening, publicGame, rememberRoom, type GameState, type RunState } from './game'
import { session } from './session'

export type ApiEnv = { Bindings: Env, Variables: { tx: Prisma.TransactionClient } }
export const api = new Hono<ApiEnv>()

api.post('/session', async c => {
  await session(c, c.var.tx, true)
  return c.body(null, 204)
})

api.post('/feedback', async c => {
  const input = await c.req.json<{ type?: unknown, message?: unknown }>().catch(() => null)
  const { type, message } = input ?? {}
  if ((type !== 'BUG' && type !== 'FEEDBACK') || typeof message !== 'string'
    || !message.trim() || message.includes('\0') || Array.from(message).length > 200) {
    return c.json({ error: 'INVALID_REQUEST' }, 400)
  }
  const db = c.var.tx
  const playerId = await session(c, db, false)
  if (!playerId) return c.json({ error: 'SESSION_REQUIRED' }, 401)
  await db.feedback.create({ data: { playerId, type, message: message.trim() } })
  return c.body(null, 204)
})

api.post('/games', async c => {
  const raw = await c.req.text()
  let input
  try {
    input = raw ? JSON.parse(raw) : {}
  } catch {
    return c.json({ error: 'INVALID_REQUEST' }, 400)
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some(key => !['playingDeck', 'replaceRoomId'].includes(key))
    || (input.playingDeck !== undefined && input.playingDeck !== 'original' && input.playingDeck !== 'green')
    || (input.replaceRoomId !== undefined && (typeof input.replaceRoomId !== 'string' || !input.replaceRoomId))) {
    return c.json({ error: 'INVALID_REQUEST' }, 400)
  }

  const db = c.var.tx
  const playerId = await session(c, db, !input.replaceRoomId)
  if (!playerId) return c.json({ error: 'SESSION_REQUIRED' }, 401)
  const active = await db.game.findFirst({
    where: { playerId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
  })
  if (input.replaceRoomId && input.replaceRoomId !== active?.roomId) {
    return c.json({ error: 'ACTIVE_GAME_CHANGED' }, 409)
  }
  if (active && !input.replaceRoomId) return c.json({ game: publicGame(active) })

  // The player row is locked by session(). Check before abandoning a live run.
  const [recent] = await db.$queryRaw<{ wait: number }[]>`
    SELECT ceil(extract(epoch FROM "startedAt" + interval '3 seconds' - clock_timestamp()))::int AS wait
    FROM "Game" WHERE "playerId" = ${playerId}::uuid
      AND "startedAt" > statement_timestamp() - interval '3 seconds'
    ORDER BY "startedAt" DESC LIMIT 1`
  if (recent?.wait > 0) return limited('creation-cooldown', recent.wait)
  if (active) {
    const last = await db.gameEvent.findFirstOrThrow({
      where: { gameId: active.id }, orderBy: { sequence: 'desc' }, select: { sequence: true },
    })
    await db.gameEvent.create({ data: {
      gameId: active.id, actionId: crypto.randomUUID(), sequence: last.sequence + 1,
      type: 'GAME_ABANDONED', payload: { reason: 'NEW_GAME' },
    } })
    const endedAt = new Date()
    await db.game.update({
      where: { id: active.id, version: active.version },
      data: { status: 'ABANDONED', endedAt, lastActionAt: endedAt, version: { increment: 1 } },
    })
  }
  const game = await db.game.create({ data: { playerId, ...opening(input.playingDeck) } })
  return c.json({ game: publicGame(game) }, 201)
})

api.get('/games/active', async c => {
  const db = c.var.tx
  const playerId = await session(c, db, false)
  const game = playerId && await db.game.findFirst({
    where: { playerId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
  })
  return c.json({ game: game ? publicGame(game) : null })
})

// session() locks the player for this transaction. Practice has its own
// version sequence, independent of scored runs and the game ledger.
api.post('/games/tutorial', async c => {
  const db = c.var.tx
  const playerId = (await session(c, db, true))!
  let row = await db.tutorialProgress.findUnique({ where: { playerId } })
  if (!row) {
    row = await db.tutorialProgress.create({ data: { playerId, lessonVersion, currentState: practice() } })
  } else if (row.lessonVersion !== lessonVersion || finished(row.currentState as GameState)) {
    row = await db.tutorialProgress.update({ where: { playerId }, data: {
      lessonVersion, currentState: practice(), version: { increment: 1 }, lastActionId: null,
      completedAt: row.lessonVersion === lessonVersion ? row.completedAt : null,
    } })
  }
  return c.json({ game: publicTutorial(row) })
})

api.get('/games/tutorial', async c => {
  const db = c.var.tx
  const playerId = await session(c, db, false)
  const row = playerId && await db.tutorialProgress.findUnique({ where: { playerId, lessonVersion } })
  if (!row) return c.json({ error: 'GAME_NOT_FOUND' }, 404)
  return c.json({ game: publicTutorial(row) })
})

api.post('/games/tutorial/actions', async c => {
  const command = parseCheckpoint(await c.req.json().catch(() => null))
  if (!command) return c.json({ error: 'INVALID_ACTION' }, 400)
  const db = c.var.tx
  const playerId = await session(c, db, false)
  const row = playerId && await db.tutorialProgress.findUnique({ where: { playerId, lessonVersion } })
  if (!row) return c.json({ error: 'GAME_NOT_FOUND' }, 404)
  if (row.lastActionId === command.actionId && command.version === row.version - 1) {
    return c.json({ game: publicTutorial(row), replayed: true })
  }
  if (row.version !== command.version) {
    return c.json({ error: 'STALE_VERSION', game: publicTutorial(row) }, 409)
  }
  // Only commit after validating every move against the saved state.
  let state = row.currentState as GameState
  for (const move of command.moves) {
    const outcome = teach(state, move)
    if ('error' in outcome) return c.json({ ...outcome, game: publicTutorial(row) }, 422)
    state = outcome.state
  }
  const updated = await db.tutorialProgress.update({
    where: { playerId: row.playerId, version: row.version },
    data: { currentState: state, version: { increment: 1 }, lastActionId: command.actionId,
      completedAt: finished(state) ? new Date() : row.completedAt },
  })
  return c.json({ game: publicTutorial(updated) })
})

api.get('/games/:roomId', async c => {
  const db = c.var.tx
  const playerId = await session(c, db, false)
  const game = playerId && await db.game.findUnique({
    where: { roomId: c.req.param('roomId'), playerId },
  })
  if (!game) return c.json({ error: 'GAME_NOT_FOUND' }, 404)
  return c.json({ game: publicGame(game) })
})

api.post('/games/:roomId/actions', async c => {
  const command = parseCheckpoint(await c.req.json().catch(() => null))
  if (!command) return c.json({ error: 'INVALID_ACTION' }, 400)

  const db = c.var.tx
  const playerId = await session(c, db, false)
  if (!playerId) return c.json({ error: 'GAME_NOT_FOUND' }, 404)

  // Keep the lock through event insertion and snapshot update. All writers
  // acquire the player lock first, including replacement in POST /games.
  const { actionId, moves } = command
  const intents = moves.map(({ actionId: _, ...intent }) => intent)
  // The first event binds the retry ID to the entire ordered checkpoint.
  // Preserve the original payload for single-action clients.
  const first = intents.length === 1 ? intents[0] : { ...intents[0], following: intents.slice(1) }
  type LockedGame = Game & { lastSequence: number, replay: boolean | null }
  const [game] = await db.$queryRaw<LockedGame[]>`
    SELECT g.*,
      (SELECT e.sequence FROM "GameEvent" e WHERE e."gameId" = g.id
        ORDER BY e.sequence DESC LIMIT 1) AS "lastSequence",
      (SELECT e.type = 'ACTION_ACCEPTED' AND e.payload = ${JSON.stringify(first)}::jsonb
        FROM "GameEvent" e WHERE e."gameId" = g.id AND e."actionId" = ${actionId}::uuid
        ORDER BY e.sequence LIMIT 1) AS replay
    FROM "Game" g
    WHERE g."roomId" = ${c.req.param('roomId')} AND g."playerId" = ${playerId}::uuid
    FOR UPDATE OF g`
  if (!game) return c.json({ error: 'GAME_NOT_FOUND' }, 404)
  if (game.replay === false) return c.json({ error: 'ACTION_ID_REUSED', game: publicGame(game) }, 409)
  if (game.replay) return c.json({ game: publicGame(game), replayed: true })
  const current = publicGame(game)
  if (current.status !== 'ACTIVE') return c.json({ error: 'GAME_CLOSED', game: current }, 409)
  if (command.version !== game.version) return c.json({ error: 'STALE_VERSION', game: current }, 409)
  if (!['original', 'green'].includes(game.playingDeck) || game.rulesVersion !== '1.0.0') {
    return c.json({ error: 'UNSUPPORTED_RULES' }, 409)
  }

  let state = game.currentState as RunState
  let status: Game['status'] = 'ACTIVE'
  const events: Prisma.GameEventCreateManyInput[] = []
  for (const [index, move] of moves.entries()) {
    const outcome = resolve(state, move, () => state.nextStock ?? stockShop())
    if ('error' in outcome) return c.json({ ...outcome, game: current }, 422)
    // Checkpoints can span rooms but must stop at a new shop or game over.
    const opened = !state.shopping && outcome.state.shopping
    if (index < moves.length - 1 && (outcome.status !== 'ACTIVE' || opened || move.type === 'JOKER')) {
      return c.json({ error: 'CHECKPOINT_REQUIRED', game: current }, 422)
    }
    const moveId = index === 0 ? actionId : crypto.randomUUID()
    for (const event of [
      { type: 'ACTION_ACCEPTED', roomNumber: state.round, payload: index === 0 ? first : intents[index] },
      ...outcome.events,
    ]) {
      events.push({ ...event, gameId: game.id, actionId: moveId, sequence: game.lastSequence + events.length + 1 })
    }
    state = rememberRoom(state, { ...outcome.state, nextStock: opened || !state.nextStock ? stockShop() : state.nextStock }, move)
    status = outcome.status
  }
  await db.gameEvent.createMany({ data: events })
  const now = new Date()
  const updated = await db.game.update({
    where: { id: game.id, version: command.version },
    data: {
      currentState: state, version: { increment: 1 }, status,
      lastActionAt: now, endedAt: status === 'ACTIVE' ? null : now,
    },
  })
  return c.json({ game: publicGame(updated), replayed: false })
})

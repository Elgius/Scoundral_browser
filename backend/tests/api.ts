import { digest } from '../src/rateLimit'
import { jokerCatalog } from '../../Frontend/src/cards/economy.ts'
import { lessons } from '../../Frontend/tests/practicePath.ts'
import { Hono } from 'hono'
import { api, type ApiEnv } from '../src/api'
import { createDb } from '../src/db'
import { opening, type publicGame } from '../src/game'

function check(ok: unknown, label: string): asserts ok {
  if (!ok) throw new Error(label)
}

// Separate test entrypoint. Never expose this route in the application.
const test = new Hono<{ Bindings: Env }>()
test.get('/', async c => {
  const db = createDb(c.env)
  const rollback = new Error('rollback fixtures')
  try {
    await db.$transaction(async tx => {
      const app = new Hono<ApiEnv>()
      app.use('*', async (ctx, next) => {
        ctx.set('tx', tx)
        await next()
      })
      app.route('/api', api)
      async function request(path: string, status: number, cookie = '', body?: object) {
        const res = await app.request('https://test.local/api/' + path, {
          method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
        check(res.status === status, path + ' expected ' + status + ' got ' + res.status)
        const header = res.headers.get('set-cookie') ?? ''
        const json = status === 204 ? {} : await res.json() as {game?: ReturnType<typeof publicGame>}
        return { game: json.game, retryAfter: res.headers.get('retry-after'), cookie: header.split(';')[0], header }
      }
      check((await request('games/active', 200)).game === null, 'empty guest')
      await request('games', 400, '', { playingDeck: 'unknown' })
      const { game, cookie, header } = await request('games', 201, '', {})
      check(header.includes('HttpOnly') && header.includes('Secure') && header.includes('SameSite=Lax'), 'cookie flags')
      check(game && game.state.hp === 20 && game.state.room.length === 4 && game.state.remainingCards === 40, 'opening')
      check(game.upcoming.length === 18 && game.nextStock && game.nextStock.length >= 2 && game.nextStock.length <= 5, 'bounded preview to shop')
      check(game.score === null && game.summary === null, 'active game has no result')
      check(!('deck' in game.state) && !('initialDeck' in game) && !('playerId' in game), 'private fields')
      const stored = await tx.game.findUniqueOrThrow({ where: { roomId: game.roomId } })
      const report = { type: 'BUG', message: 'a'.repeat(199) + '🐞' }
      await request('feedback', 401, '', report)
      await request('feedback', 400, cookie, { ...report, message: report.message + 'x' })
      await request('feedback', 400, cookie, { ...report, message: '  ' })
      await request('feedback', 400, cookie, { ...report, type: 'OTHER' })
      await request('feedback', 204, cookie, report)
      await request('feedback', 204, cookie, { type: 'FEEDBACK', message: ' Nice game! ' })
      const reports = await tx.feedback.findMany({ where: { playerId: stored.playerId } })
      check(reports.length === 2 && reports.some(r => r.type === 'BUG' && r.message === report.message)
        && reports.some(r => r.type === 'FEEDBACK' && r.message === 'Nice game!'), 'feedback saved')
      const cards = stored.initialDeck as {id: string}[]
      check(new Set(cards.map(card => card.id)).size === 44, 'unique deck')
      check(cards.slice(0, 4).every((card, i) => card.id === game.state.room[i].id), 'deal order')
      check((await request('games', 200, cookie, {})).game?.roomId === game.roomId, 'repeat start')
      check((await request('games/active', 200, cookie)).game?.roomId === game.roomId, 'resume')
      const path = 'games/' + game.roomId
      check((await request(path, 200, cookie)).game?.roomId === game.roomId, 'owner')
      const other = await request('session', 204, '', {})
      await request(path, 404, other.cookie)
      await request(path, 404)
      // Use a fresh timestamp rather than the long test transaction's start time.
      const currentPlayer = await tx.player.findFirstOrThrow({ where: { id: { not: stored.playerId },
        sessionHash: await digest(other.cookie.split('=')[1]) } })
      const fresh = await tx.game.create({ data: {
        ...opening(), playerId: currentPlayer.id, startedAt: new Date(),
      } })
      const cooldown = await request('games', 429, other.cookie, { replaceRoomId: fresh.roomId })
      check(Number(cooldown.retryAfter) > 0, 'creation cooldown')
      check((await request('games', 200, other.cookie, {})).game?.roomId === fresh.roomId, 'cooldown preserves resume')
      const tutorial = 'games/tutorial'
      const practice = (await request(tutorial, 200, cookie, {})).game
      check(practice?.version === 0 && practice.roomId === 'tutorial', 'practice started')
      await request(tutorial, 404, other.cookie)
      const move = (type: string, version: number, cardId?: string) =>
        ({ type, version, cardId, actionId: crypto.randomUUID() })
      const step = tutorial + '/actions'
      await request(step, 422, cookie, move('FLEE', 0))
      const first = move('EQUIP', 0, 'diamonds-4')
      await request(step, 404, other.cookie, first)
      await request(step, 200, cookie, first)
      check((await request(step, 200, cookie, first)).game?.version === 1, 'tutorial retry')
      await request(step, 409, cookie, move('FLEE', 0))
      check((await request(tutorial, 200, cookie, {})).game?.state.weapon === 4, 'practice resumed')
      const guided = lessons.map(lesson => 'cardId' in lesson
        ? { type: lesson.type, cardId: lesson.cardId } : { type: lesson.type })
      const checkpoint = (version: number, moves: object[]) => ({ version, moves, actionId: crypto.randomUUID() })
      await request(step, 400, cookie, checkpoint(1, []))
      await request(step, 400, cookie, checkpoint(1, [{ ...guided[1], hp: 20 }]))
      await request(step, 422, cookie, checkpoint(1, [guided[1], guided[3]]))
      check((await request(tutorial, 200, cookie)).game?.state.actions === 1, 'invalid batch is atomic')
      const room = checkpoint(1, guided.slice(1, 3))
      await request(step, 200, cookie, room)
      check((await request(step, 200, cookie, room)).game?.version === 2, 'room retry')
      await request(step, 409, cookie, checkpoint(1, guided.slice(1, 3)))
      await request(step, 200, cookie, checkpoint(2, guided.slice(3, 6)))
      await request(step, 200, cookie, checkpoint(3, guided.slice(6, 9)))
      await request(step, 200, cookie, checkpoint(4, guided.slice(9)))
      check((await request(tutorial, 200, cookie)).game?.state.offers.length === 5, 'shop restored')
      const done = (await request(step, 200, cookie, checkpoint(5, [
        { type: 'CLOSE_SHOP' }, { type: 'EQUIP', cardId: 'diamonds-6' },
        { type: 'STRIKE', cardId: 'clubs-5' }, { type: 'STRIKE', cardId: 'spades-3' },
      ]))).game
      check(done?.status === 'WON' && done.score === null, 'unscored practice')
      check((await tx.tutorialProgress.findUniqueOrThrow({ where: { playerId: stored.playerId } })).completedAt, 'completion saved')
      check((await request(tutorial, 200, cookie, {})).game?.state.actions === 0, 'replay')
      check((await request('games/active', 200, cookie)).game?.roomId === game.roomId, 'practice preserved run')
      const replace = { replaceRoomId: game.roomId }
      const replacement = await request('games', 201, cookie, replace)
      check(replacement.game && replacement.game.roomId !== game.roomId, 'replacement')
      await request('games', 409, cookie, replace)
      check((await request(path, 200, cookie)).game?.status === 'ABANDONED', 'archive')
      const events = await tx.gameLedger.findMany({ where: { roomId: game.roomId }, orderBy: { sequence: 'asc' } })
      check(events.map(e => e.type).join() === 'GAME_STARTED,ROOM_DEALT,GAME_ABANDONED', 'ledger')
      check(events.every(e => e.endedAt && e.playingDeck === 'original'), 'metadata')
      const expired = await tx.game.create({
        data: {
          playerId: stored.playerId, rulesVersion: '1.0.0', initialDeck: cards,
          currentState: { ...game.state, deck: cards.slice(4) },
          startedAt: new Date(Date.now() - 15 * 86400000),
        },
      })
      const archive = (await request('games/' + expired.roomId, 200, cookie)).game
      check(archive?.status === 'EXPIRED' && archive.endedAt === archive.expiresAt, 'expired room')
      const actions = 'games/' + replacement.game.roomId + '/actions'
      const flee = { type: 'FLEE', actionId: crypto.randomUUID(), version: 0 }
      await request(actions, 404, other.cookie, flee)
      await request(actions, 404, '', flee)
      await request(path + '/actions', 409, cookie, flee)
      await request('games/' + expired.roomId + '/actions', 409, cookie, flee)
      await request(actions, 400, cookie, { ...flee, gold: 100 })
      await request(actions, 422, cookie, { ...flee, type: 'PUNCH', cardId: 'missing' })
      const moved = (await request(actions, 200, cookie, flee)).game
      check(moved?.version === 1 && moved.state.escapes === 2 && moved.state.round === 2, 'flee')
      check(!('deck' in moved.state), 'hidden deck')
      check((await request(actions, 200, cookie, flee)).game?.version === 1, 'retry')
      await request(actions, 409, cookie, { ...flee, type: 'ABANDON' })
      await request(actions, 409, cookie, { ...flee, actionId: crypto.randomUUID() })
      const end = { type: 'ABANDON', actionId: crypto.randomUUID(), version: 1 }
      const closed = (await request(actions, 200, cookie, end)).game
      check(closed?.status === 'ABANDONED' && closed.endedAt && closed.version === 2, 'end')
      check(closed.score === null && closed.summary === null, 'abandonment is unscored')
      await request(actions, 200, cookie, end)
      await request(actions, 409, cookie, { ...flee, version: 2, actionId: crypto.randomUUID() })
      const log = await tx.gameLedger.findMany({ where: { roomId: moved.roomId }, orderBy: { sequence: 'asc' } })
      check(log.map(e => e.type).join() === 'GAME_STARTED,ROOM_DEALT,ACTION_ACCEPTED,ROOM_ESCAPED,ROOM_DEALT,ACTION_ACCEPTED,GAME_ABANDONED', 'action ledger')
      check(log.every((e, i) => e.sequence === i + 1 && e.endedAt), 'sequence and final metadata')
      const seed = opening()
      const ids = ['diamonds-7', 'clubs-9', 'hearts-3', 'spades-4']
      const weapons = ['diamonds-2', 'diamonds-3', 'diamonds-4', 'diamonds-5', 'diamonds-6', 'diamonds-8']
      const deck = seed.initialDeck.filter(card => !ids.includes(card.id) && !weapons.includes(card.id))
      const batchGame = await tx.game.create({ data: {
        ...seed, playerId: stored.playerId, currentState: {
          ...seed.currentState, room: ids.map(id => seed.initialDeck.find(card => card.id === id)!),
          deck: [...deck.slice(0, 3), ...weapons.map(id => seed.initialDeck.find(card => card.id === id)!), ...deck.slice(3)],
        },
      } })
      const batchUrl = 'games/' + batchGame.roomId + '/actions'
      const moves = [{ type: 'EQUIP', cardId: ids[0] }, { type: 'STRIKE', cardId: ids[1] },
        { type: 'DRINK', cardId: ids[2] }]
      await request(batchUrl, 422, cookie, checkpoint(0, [moves[0], moves[0]]))
      await request(batchUrl, 422, cookie, checkpoint(0, [...moves, { type: 'EQUIP', cardId: 'missing' }]))
      check(await tx.gameEvent.count({ where: { gameId: batchGame.id } }) === 2, 'failed batches leave no events')
      const batch = checkpoint(0, [...moves, { type: 'FLEE' }, ...weapons.map(cardId => ({ type: 'EQUIP', cardId }))])
      const dealt = (await request(batchUrl, 200, cookie, batch)).game!
      check(dealt.version === 1 && dealt.state.round === 5 && dealt.state.actions === 10 && dealt.state.shopping &&
        dealt.state.hp === 20 && dealt.state.gold === 9 && dealt.state.remainingCards === 31, 'checkpoint deal')
      check((await request(batchUrl, 200, cookie, batch)).game?.version === 1, 'batch retry')
      await request(batchUrl, 409, cookie, { ...batch, moves: moves.slice(0, 2) })
      const accepted = await tx.gameEvent.findMany({ where: { gameId: batchGame.id, type: 'ACTION_ACCEPTED' } })
      check(accepted.length === 10 && new Set(accepted.map(e => e.actionId)).size === 10, 'one ledger ID per move')
      await request(batchUrl, 200, cookie, { ...end, actionId: crypto.randomUUID() })
      // A paid duel should survive retries and only score the reduced survivor.
      const duelSeed = opening()
      const mage = jokerCatalog.find(item => item.effect === 'MIRROR_MAGE')!
      const fighters = ['clubs-14', 'spades-12']
      const duel = await tx.game.create({ data: {
        ...duelSeed, playerId: stored.playerId, currentState: {
          ...duelSeed.currentState, shopping: true, gold: 30, deck: [],
          room: fighters.map(id => duelSeed.initialDeck.find(card => card.id === id)!),
          offers: [{ ...mage, id: 'mage', monster: false }],
        },
      } })
      const duelUrl = 'games/' + duel.roomId + '/actions'
      const cast = { type: 'JOKER', effect: 'MIRROR_MAGE', targets: fighters }
      const punch = { type: 'PUNCH', cardId: fighters[0] }
      await request(duelUrl, 422, cookie, checkpoint(0, [cast, punch]))
      const activation = checkpoint(0, [cast])
      for (let i = 0; i < 2; i++) {
        const after = (await request(duelUrl, 200, cookie, activation)).game!
        check(after.version === 1 && after.state.gold === 30 - mage.price && after.state.actions === 0 &&
          after.state.room.length === 1 && after.state.room[0].value === 2, 'single paid duel')
      }
      const finished = (await request(duelUrl, 200, cookie, checkpoint(1, [punch]))).game!
      const totals = finished.summary
      check(totals && typeof totals === 'object' && !Array.isArray(totals) && totals.goldSpent === mage.price &&
        totals.goldEarned === 2 && totals.monstersDefeated === 1 && finished.score === 775, 'duel totals')
      // Seed a near-final room so the whole shop and end-of-run flow is deterministic.
      for (const hp of [4, 5]) {
        const setup = opening()
        const room = ['clubs-2', 'spades-2'].map(id => setup.initialDeck.find(c => c.id === id)!)
        const final = await tx.game.create({ data: {
          ...setup, playerId: stored.playerId,
          currentState: { ...setup.currentState, hp, room, deck: [], gold: 30, actions: 9 },
        } })
        const url = 'games/' + final.roomId
        const act = async (version: number, fields: object) => {
          const body = { actionId: crypto.randomUUID(), version, ...fields }
          return (await request(url + '/actions', 200, cookie, body)).game!
        }
        await request(url + '/actions', 422, cookie, checkpoint(0, [
          { type: 'PUNCH', cardId: 'clubs-2' }, { type: 'CLOSE_SHOP' },
        ]))
        const shop = await act(0, { type: 'PUNCH', cardId: 'clubs-2' })
        check(shop.state.shopping && shop.state.offers.length === setup.currentState.nextStock?.length, 'shop opened')
        const offer = shop.state.offers[0]
        check(offer.name === setup.currentState.nextStock?.[0].name, 'previewed shop matches')
        const reload = (await request(url, 200, cookie)).game!
        check(reload.state.offers[0].id === offer.id, 'stable stock')
        const bought = await act(1, { type: 'PURCHASE', cardId: offer.id, mode: 'STORE' })
        check(bought.state.gold === 32 - offer.price && bought.state.actions === 10 &&
          bought.state.bag[0].id === offer.id && bought.state.offers.length === shop.state.offers.length - 1, 'buy once')
        await act(2, { type: 'CLOSE_SHOP' })
        const lastMove = { actionId: crypto.randomUUID(), version: 3, type: 'PUNCH', cardId: 'spades-2' }
        const result = (await request(url + '/actions', 200, cookie, lastMove)).game!
        check(result.status === (hp === 4 ? 'LOST' : 'WON') && result.endedAt, 'game over')
        const won = hp === 5
        check(result.score === (won ? 625 : 20), 'score with victory bonuses')
        const stats = result.summary
        check(stats && typeof stats === 'object' && !Array.isArray(stats), 'summary')
        check(stats.monstersDefeated === (won ? 2 : 1) && stats.killedBy === (won ? null : 'spades-2'), 'lethal hit')
        check(stats.damageTaken === 4 && stats.goldSpent === offer.price && stats.goldEarned === (won ? 4 : 2), 'totals')
        check(stats.roomsCleared === (won ? 1 : 0), 'last room')
        const retry = (await request(url + '/actions', 200, cookie, lastMove)).game!
        const saved = (await request(url, 200, cookie)).game!
        for (const copy of [retry, saved]) {
          check(copy.score === result.score && JSON.stringify(copy.summary) === JSON.stringify(stats), 'stable result')
        }
        const terminal = await tx.gameLedger.findFirstOrThrow({
          where: { gameId: final.id }, orderBy: { sequence: 'desc' },
        })
        check(terminal.type === 'GAME_' + result.status && terminal.endedAt, 'terminal ledger')
      }
      await tx.player.update({
        where: { id: stored.playerId }, data: { lastSeenAt: new Date(Date.now() - 91 * 86400000) },
      })
      await request(path, 404, cookie)
      check((await request('games/active', 200, cookie)).game === null, 'expired session')
      throw rollback
    }, { timeout: 60000 })
  } catch (error) {
    if (error !== rollback) throw error
    return c.text('API checks passed and fixtures rolled back')
  } finally {
    await db.$disconnect()
  }
  throw new Error('Test did not roll back')
})

export default test

import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGame, runSession } from '../src/api.ts'
import { currentRecovery, retryAfter, retryDelay } from '../src/recovery.ts'

const game = { roomId: 'room1', version: 3, status: 'ACTIVE' }
const key = 'scoudral:pending:room1'
const command = { type: 'FLEE', actionId: crypto.randomUUID(), version: 3 }

function storage(t) {
  const values = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, value: {
      getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v),
      removeItem: k => values.delete(k),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else delete globalThis.sessionStorage
  })
  return values
}

test('backoff grows exponentially and caps at thirty seconds', () => {
  for (const [i, minimum] of [1000, 2000, 4000, 8000, 16000, 30000, 30000].entries()) {
    const delay = retryDelay(i)
    assert.ok(delay >= minimum && delay <= Math.min(30000, minimum + 250))
  }
  assert.equal(retryAfter('3'), 3000)
  assert.equal(retryAfter(null), 60000)
})

for (const version of [3, 4]) {
  test('reload ignores legacy pending actions at version ' + version, async t => {
    const values = storage(t)
    values.set(key, JSON.stringify(command))
    const calls = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push([url, options.method])
      return Response.json({ game: { ...game, version: options.body ? 4 : version } })
    })
    const latest = await loadGame(game.roomId, new AbortController().signal)
    assert.equal(latest.version, version)
    assert.deepEqual(calls, [['/api/games/room1', 'GET']])
  })
}

test('server cooldown cannot be skipped and retry preserves the original intent', async t => {
  const values = storage(t)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls.push({ body: options.body, time: Date.now() })
    assert.equal(values.has(key), false)
    if (calls.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '1' } })
    return Response.json({ game: { ...game, version: 4 } })
  })
  const run = runSession(opening())
  run.play(moves[0])
  const pending = run.flush()
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(currentRecovery().phase, 'limited')
  assert.equal(currentRecovery().retry, undefined)
  assert.equal((await pending).version, 4)
  assert.equal(calls[1].body, calls[0].body)
  assert.ok(calls[1].time - calls[0].time >= 1000)
  assert.equal(values.size, 0)
  assert.equal(currentRecovery(), undefined)
})

test('aborting a load during an outage stops retries without replaying legacy moves', async t => {
  const values = storage(t)
  values.set(key, JSON.stringify(command))
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  const pending = loadGame(game.roomId, controller.signal)
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(currentRecovery().phase, 'waiting')
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(currentRecovery(), undefined)
  assert.equal(values.get(key), JSON.stringify(command))
})

test('tutorial reload retries a lost checkpoint response before saving the next partial room', async t => {
  const values = storage(t)
  const pending = 'scoudral:tutorial:checkpoints'
  const batches = [
    { version: 0, actionId: crypto.randomUUID(), moves: [{ type: 'EQUIP', cardId: 'diamonds-4' }] },
    { version: 1, actionId: crypto.randomUUID(), moves: [{ type: 'STRIKE', cardId: 'clubs-7' }] },
  ]
  values.set(pending, JSON.stringify(batches))
  const saved = { ...game, roomId: 'tutorial', tutorial: true, version: 1 }
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (!options.body) return Response.json({ game: saved })
    sent.push(JSON.parse(options.body))
    return Response.json({ game: { ...saved, version: sent.length } })
  })
  const restored = await loadGame('tutorial', new AbortController().signal)
  assert.deepEqual(sent, batches)
  assert.equal(restored.version, 2)
  assert.equal(values.has(pending), false)
})

import { lessons } from './practicePath.ts'
import { jokerCatalog, stockShop, tutorialStock } from '../src/cards/economy.ts'
import { practice } from '../../backend/src/tutorial.ts'

function opening() {
  const { deck, ...visible } = practice()
  return { ...game, state: { ...visible, remainingCards: deck.length },
    upcoming: deck, nextStock: stockShop(() => 0) }
}

const moves = lessons.map(({ type, cardId }) => cardId ? { type, cardId } : { type })

test('room deals, bag use and fleeing play locally until a single background shop save', async t => {
  const values = storage(t)
  const run = runSession(opening())
  const response = Promise.withResolvers()
  const fetch = t.mock.method(globalThis, 'fetch', () => response.promise)
  for (const move of moves.slice(0, -1)) {
    const next = run.play(move)
    assert.equal(next.status, 'ACTIVE')
    assert.equal(fetch.mock.callCount(), 0)
  }
  const shop = run.play(moves.at(-1))
  assert.equal(shop.state.round, 5)
  assert.equal(shop.state.hp, 14)
  assert.equal(shop.state.gold, 23)
  assert.equal(shop.state.shopping, true)
  assert.equal(shop.state.offers.length, 2)
  assert.equal(fetch.mock.callCount(), 1)
  const options = fetch.mock.calls[0].arguments[1]
  const sent = JSON.parse(options.body)
  assert.deepEqual(sent.moves, moves)
  assert.equal(sent.version, 3)
  assert.equal(options.keepalive, true)
  assert.equal(values.has(key), false)
  const saving = run.flush()
  const purchase = { type: 'PURCHASE', cardId: shop.state.offers[0].id, mode: 'STORE' }
  const bought = run.play(purchase)
  assert.equal(bought.state.gold, 1)
  const close = { type: 'CLOSE_SHOP' }
  const closed = run.play(close)
  assert.equal(closed.state.bag.length, 1)
  response.resolve(Response.json({ game: { ...shop, version: 4 } }))
  await saving
  const equip = { type: 'EQUIP', cardId: purchase.cardId }
  const equipped = run.play(equip)
  assert.equal(equipped.state.weapon, 11)
  assert.equal(equipped.state.gold, 1)
  assert.equal(fetch.mock.callCount(), 1)
  fetch.mock.mockImplementation(async () => Response.json({ game: { ...equipped, version: 5 } }))
  await run.flush()
  const second = JSON.parse(fetch.mock.calls[1].arguments[1].body)
  assert.equal(second.version, 4)
  assert.deepEqual(second.moves, [purchase, close, equip])
})

test('refresh discards unsubmitted moves and reads only the last server checkpoint', async t => {
  const values = storage(t)
  const initial = opening()
  const run = runSession(initial)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: initial }))
  for (const move of moves.slice(0, 6)) run.play(move)
  assert.equal(run.dirty(), true)
  assert.equal(values.size, 0)
  assert.deepEqual(await loadGame(game.roomId, new AbortController().signal), initial)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(fetch.mock.calls[0].arguments[1].method, 'GET')
})

test('stale saves restore the authoritative snapshot, including during a background save', async t => {
  storage(t)
  const remote = { ...opening(), version: 4 }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'STALE_VERSION', game: remote }, { status: 409 }))
  const conflict = Promise.withResolvers()
  const run = runSession(opening(), conflict.resolve)
  for (const move of moves) run.play(move)
  run.play({ type: 'CLOSE_SHOP' })
  assert.equal((await conflict.promise).message, 'STALE_VERSION')
  assert.deepEqual(run.confirmed(), remote)
  assert.equal(run.dirty(), false)
})

test('lethal moves save immediately and use the server result', async t => {
  storage(t)
  const initial = opening()
  initial.state.hp = 1
  const lost = { ...initial, version: 4, status: 'LOST', score: 0 }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: lost }))
  const run = runSession(initial)
  run.play(moves[0])
  assert.deepEqual(await run.play(moves[1]), lost)
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body).moves, moves.slice(0, 2))
})

test('blocked browser storage still permits local dealing without network saves', async t => {
  storage(t)
  sessionStorage.setItem = () => { throw new Error('storage blocked') }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: opening() }))
  const run = runSession(opening())
  for (const move of moves.slice(0, 9)) run.play(move)
  assert.equal(fetch.mock.callCount(), 0)
})

import { publicGame } from '../../backend/src/game.ts'
import { resolve } from '../src/cards/engine.ts'

test('bounded previews match full server deals through the 10, 15 and 20 action intervals', async t => {
  storage(t)
  const cards = Array.from({ length: 44 }, (_, i) =>
    ({ id: 'fixture-' + i, suit: 'diamonds', value: 2 + i % 9, monster: false }))
  let state = { ...opening().state, room: cards.slice(0, 4), deck: cards.slice(4), nextStock: tutorialStock }
  let version = 0
  const snapshot = () => publicGame({ ...game, version, currentState: state, expiresAt: new Date(Date.now() + 60000) })
  const batches = []
  const run = runSession(snapshot())
  assert.equal(snapshot().upcoming.length, 18)
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    batches.push(JSON.parse(options.body))
    version++
    return Response.json({ game: snapshot() })
  })
  for (let i = 1; i <= 45; i++) {
    if (state.shopping) {
      const visit = i === 11 ? { type: 'REAP', cardId: state.room[0].id } : { type: 'CLOSE_SHOP' }
      state = resolve(state, visit).state
      assert.deepEqual(run.play(visit).state, snapshot().state)
    }
    const move = i <= 3 ? { type: 'FLEE' } : { type: 'EQUIP', cardId: state.room[0].id }
    state = resolve(state, move, () => state.nextStock).state
    const local = run.play(move)
    assert.deepEqual(local.state, snapshot().state)
    if (state.shopping) await run.flush()
  }
  assert.deepEqual(batches.map(batch => batch.moves.length), [10, 16, 21])
  assert.deepEqual(batches.map(batch => batch.version), [0, 1, 2])
})

test('a randomized Joker waits for the server and replaces the local draw preview', async t => {
  storage(t)
  const initial = opening()
  const trickster = jokerCatalog.find(card => card.effect === 'TRICKSTER')
  initial.state.shopping = true
  initial.state.offers = [{ ...tutorialStock[0], id: 'weapon', monster: false }, { ...trickster, id: 'swap', monster: false }]
  initial.state.gold = 30
  const run = runSession(initial)
  const commands = [
    { type: 'PURCHASE', mode: 'STORE', cardId: 'swap' },
    { type: 'CLOSE_SHOP' },
    { type: 'JOKER', effect: 'TRICKSTER', targets: [initial.state.room[0].id] },
  ]
  const response = Promise.withResolvers()
  const fetch = t.mock.method(globalThis, 'fetch', () => response.promise)
  run.play(commands[0])
  run.play(commands[1])
  const pending = run.play(commands[2])
  assert.ok(pending instanceof Promise)
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body).moves, commands)
  const { remainingCards, ...visible } = initial.state
  const { deck, ...state } = commands.reduce((s, m) => resolve(s, m, undefined, () => .99).state,
    { ...visible, deck: initial.upcoming })
  const saved = { ...initial, state: { ...state, remainingCards }, upcoming: deck, version: initial.version + 1 }
  response.resolve(Response.json({ game: saved }))
  assert.deepEqual(await pending, saved)
  assert.equal(run.dirty(), false)
})

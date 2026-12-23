import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGame, runSession, submit } from '../src/api.ts'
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
  test('reload reconciles pending action against version ' + version, async t => {
    const values = storage(t)
    values.set(key, JSON.stringify(command))
    const calls = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push([url, options.method])
      if (options.method === 'POST') assert.deepEqual(JSON.parse(options.body), command)
      return Response.json({ game: { ...game, version: options.body ? 4 : version } })
    })
    const latest = await loadGame(game.roomId, new AbortController().signal)
    assert.equal(latest.version, 4)
    assert.equal(calls.length, version === 3 ? 2 : 1)
    assert.equal(values.size, 0)
  })
}

test('server cooldown cannot be skipped and retry preserves the original intent', async t => {
  const values = storage(t)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls.push({ body: options.body, time: Date.now() })
    assert.equal(values.get(key), options.body)
    if (calls.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '1' } })
    return Response.json({ game: { ...game, version: 4 } })
  })
  const pending = submit(game, { type: 'FLEE' })
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(currentRecovery().phase, 'limited')
  assert.equal(currentRecovery().retry, undefined)
  assert.equal((await pending).version, 4)
  assert.equal(calls[1].body, calls[0].body)
  assert.ok(calls[1].time - calls[0].time >= 1000)
  assert.equal(values.size, 0)
  assert.equal(currentRecovery(), undefined)
})

test('aborting during an outage stops retries without losing a pending move', async t => {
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

const opening = {
  ...game, state: {
    room: [
      { id: 'diamonds-7', value: 7, suit: 'diamonds', monster: false },
      { id: 'clubs-9', value: 9, suit: 'clubs', monster: true },
      { id: 'hearts-3', value: 3, suit: 'hearts', monster: false },
      { id: 'spades-4', value: 4, suit: 'spades', monster: true },
    ],
    remainingCards: 40, bag: [], offers: [], shopping: false, actions: 0,
    hp: 20, limit: null, weapon: 0, escapes: 3, round: 1, turn: 0, drank: false, gold: 0,
  },
}
const equip = { type: 'EQUIP', cardId: 'diamonds-7' }
const strike = { type: 'STRIKE', cardId: 'clubs-9' }
const drink = { type: 'DRINK', cardId: 'hearts-3' }

test('a room plays locally until the deal and saves exactly one ordered checkpoint', async t => {
  const values = storage(t)
  const run = runSession(opening)
  const saved = { ...opening, version: 4 }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: saved }))
  const armed = run.play(opening, equip)
  assert.equal(armed.state.weapon, 7)
  const hit = run.play(armed, strike)
  assert.equal(hit.state.hp, 18)
  assert.equal(hit.state.gold, 9)
  assert.equal(hit.state.remainingCards, 40)
  assert.equal('deck' in hit.state, false)
  assert.equal(fetch.mock.callCount(), 0)
  const draft = JSON.parse(values.get(key))
  assert.deepEqual(draft.moves, [equip, strike])
  const pending = run.play(hit, drink)
  assert.equal(run.flush(), pending)
  assert.equal(run.play(hit, drink), undefined)
  assert.deepEqual(await pending, saved)
  assert.equal(fetch.mock.callCount(), 1)
  const options = fetch.mock.calls[0].arguments[1]
  assert.deepEqual(JSON.parse(options.body), { ...draft, moves: [equip, strike, drink] })
  assert.equal(options.keepalive, true)
  assert.equal(values.has(key), false)
})

test('partial run reload resends the saved draft including its original ID', async t => {
  const values = storage(t)
  const run = runSession(opening)
  run.play(opening, equip)
  const draft = values.get(key)
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (!options.body) return Response.json({ game: opening })
    assert.equal(options.body, draft)
    return Response.json({ game: { ...opening, version: 4 } })
  })
  assert.equal((await loadGame(game.roomId, new AbortController().signal)).version, 4)
  assert.equal(values.has(key), false)
})

test('conflicts discard the entire draft and restore the authoritative game', async t => {
  const values = storage(t)
  const run = runSession(opening)
  const remote = { ...opening, version: 4 }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'STALE_VERSION', game: remote }, { status: 409 }))
  const armed = run.play(opening, equip)
  await assert.rejects(run.play(armed, { type: 'FLEE' }), /STALE_VERSION/)
  assert.deepEqual(run.confirmed(), remote)
  assert.equal(run.dirty(), false)
  assert.equal(values.has(key), false)
})

test('shop opening and lethal moves require server confirmation', async t => {
  storage(t)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: opening }))
  for (const changes of [{ actions: 9 }, { hp: 9 }]) {
    const start = { ...opening, state: { ...opening.state, ...changes } }
    const pending = runSession(start).play(start, { type: 'PUNCH', cardId: 'clubs-9' })
    assert.ok(pending instanceof Promise)
    await pending
  }
  assert.equal(fetch.mock.callCount(), 2)
})

test('shop purchases and closing the shop share a checkpoint with the next moves', async t => {
  const values = storage(t)
  const offer = { id: 'joker-10-diamonds-0', suit: 'diamonds', value: 11, price: 22,
    monster: false, name: 'Dagger', index: 0 }
  const shop = { ...opening, state: { ...opening.state, shopping: true, gold: 30, actions: 10,
    offers: [offer, { ...offer, id: 'joker-10-diamonds-1', index: 1 }] } }
  const run = runSession(shop)
  const purchase = { type: 'PURCHASE', cardId: offer.id, mode: 'STORE' }
  const close = { type: 'CLOSE_SHOP' }
  const bought = run.play(shop, purchase)
  assert.equal(bought.state.gold, 8)
  assert.equal(bought.state.bag[0].id, offer.id)
  const closed = run.play(bought, close)
  assert.equal(closed.state.shopping, false)
  assert.equal(closed.state.turn, 0)
  const armed = run.play(closed, equip)
  assert.equal(armed.state.turn, 1)
  assert.deepEqual(JSON.parse(values.get(key)).moves, [purchase, close, equip])
})

test('when storage is disabled each move waits for confirmation', async t => {
  storage(t)
  sessionStorage.setItem = () => { throw new Error('storage blocked') }
  const run = runSession(opening)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: opening }))
  const result = run.play(opening, equip)
  assert.ok(result instanceof Promise)
  await result
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(run.dirty(), false)
})

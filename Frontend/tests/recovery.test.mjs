import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGame, submit } from '../src/api.ts'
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

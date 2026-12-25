import test from 'node:test'
import assert from 'node:assert/strict'
import { activeGame, GameError, loadGame, startGame, runSession } from '../src/api.ts'

const game = { roomId: 'demo', version: 2, status: 'ACTIVE', state: {} }

test('guest game lifecycle uses the same origin and explicit replacement', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options.method, options.body && JSON.parse(options.body)])
    if (url === '/api/session') return new Response(null, { status: 204 })
    return Response.json({ game: url.endsWith('/active') ? null : game })
  })
  assert.equal(await activeGame(), null)
  assert.deepEqual(await startGame(), game)
  assert.deepEqual(await loadGame('demo', new AbortController().signal), game)
  await startGame('demo')
  await startGame(undefined, 'green')
  await startGame('demo', 'green')
  assert.deepEqual(requests, [
    ['/api/games/active', 'GET', undefined],
    ['/api/session', 'POST', {}],
    ['/api/games', 'POST', {}],
    ['/api/games/demo', 'GET', undefined],
    ['/api/games', 'POST', { replaceRoomId: 'demo' }],
    ['/api/games', 'POST', { playingDeck: 'green' }],
    ['/api/games', 'POST', { replaceRoomId: 'demo', playingDeck: 'green' }],
  ])
})

test('lost purchase response retries once with the same version and action ID', async t => {
  const calls = []
  const move = { type: 'PURCHASE', cardId: 'offer', mode: 'STORE' }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, JSON.parse(options.body)])
    if (calls.length === 1) throw new TypeError('connection lost')
    return Response.json({ game: { ...game, version: 3 }, replayed: true })
  })
  assert.equal((await runSession(game).play(move)).version, 3)
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0], calls[1])
  const actionId = calls[0][1].actionId
  assert.ok(actionId)
  assert.deepEqual(calls[0], ['/api/games/demo/actions', { moves: [move], version: 2, actionId }])
})

test('version conflict provides the current snapshot without replaying a stale action', async t => {
  const current = { ...game, version: 4 }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'STALE_VERSION', game: current }, { status: 409 }))
  await assert.rejects(runSession(game).play({ type: 'FLEE' }), error => {
    assert.ok(error instanceof GameError)
    assert.deepEqual(error.game, current)
    return true
  })
  assert.equal(fetch.mock.callCount(), 1)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { practice, publicTutorial, teach } from '../../backend/src/tutorial.ts'
import { lessons } from './practicePath.ts'
import { tutorialSession } from '../src/tutorialSave.ts'

const guided = lessons.map(({ type, cardId }) => cardId ? { type, cardId } : { type })
const opening = () => publicTutorial({ currentState: practice(), version: 0 })

test('slow saves never block moves, overlap, or rewind later rooms', async t => {
  const first = Promise.withResolvers()
  const calls = []
  let remote = practice()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const batch = JSON.parse(options.body)
    calls.push({ url, ...batch })
    if (calls.length === 1) await first.promise
    for (const move of batch.moves) remote = teach(remote, move).state
    return Response.json({ game: publicTutorial({ currentState: remote, version: calls.length }) })
  })
  const session = tutorialSession(opening(), assert.fail)
  session.play(guided[0])
  session.play(guided[1])
  assert.equal(calls.length, 0)
  for (const move of guided.slice(2)) session.play(move)
  assert.equal(calls.length, 1)
  const local = session.play({ type: 'CLOSE_SHOP' })
  assert.equal(local.state.round, 5)
  assert.equal(local.state.shopping, false)
  first.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 4)
  session.play({ type: 'EQUIP', cardId: 'diamonds-6' })
  session.play({ type: 'STRIKE', cardId: 'clubs-5' })
  const done = session.play({ type: 'STRIKE', cardId: 'spades-3' })
  assert.equal(done.status, 'WON')
  assert.equal(await session.flush(), true)
  assert.deepEqual(calls.map(c => c.moves.length), [3, 3, 3, 1, 4])
  assert.deepEqual(calls.map(c => c.version), [0, 1, 2, 3, 4])
  assert.ok(calls.every(c => c.url === '/api/games/tutorial/actions'))
  assert.deepEqual(done, publicTutorial({ currentState: remote, version: 5 }))
})

test('exit flushes the partial room once and waits for the acknowledgement', async t => {
  const response = Promise.withResolvers()
  const fetch = t.mock.method(globalThis, 'fetch', () => response.promise)
  const session = tutorialSession(opening(), assert.fail)
  const game = session.play(guided[0])
  const exiting = session.flush()
  assert.equal(session.flush(), exiting)
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body).moves, guided.slice(0, 1))
  response.resolve(Response.json({ game }))
  assert.equal(await exiting, true)
  assert.equal(await session.flush(), true)
  assert.equal(fetch.mock.callCount(), 1)
})

test('a stale checkpoint discards speculative moves and resumes from the server', async t => {
  let conflict
  const latest = { ...opening(), version: 3 }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'STALE_VERSION', game: latest }, { status: 409 }))
  const session = tutorialSession(opening(), error => { conflict = error })
  for (const move of guided.slice(0, 5)) session.play(move)
  assert.equal(await session.flush(), false)
  assert.deepEqual(conflict.game, latest)
  assert.equal(session.play(guided[0]).version, 4)
})

test('practice accepts different solutions and hints always leave a solvable room', async () => {
  const { suggestMove } = await import('../src/cards/tutorial.ts')
  const { roomMoves } = await import('../src/cards/engine.ts')
  function explore(state) {
    if (state.shopping) {
      assert.equal(state.round, 5)
      assert.equal(state.actions, 10)
      return 1
    }
    const moves = [...roomMoves(state), { type: 'FLEE' }]
    const options = moves.filter(move => !teach(state, move).error)
    assert.ok(options.length)
    assert.ok(options.some(move => JSON.stringify(move) === JSON.stringify(suggestMove(state))))
    return options.reduce((count, move) => count + explore(teach(state, move).state), 0)
  }
  assert.ok(explore(practice()) > 1)
})

test('a failed attempt consumes no actions and never enters the save batch', async t => {
  const save = t.mock.method(globalThis, 'fetch', async () => Response.json({ game: opening() }))
  const session = tutorialSession(opening(), assert.fail)
  assert.equal(session.play({ type: 'PUNCH', cardId: 'clubs-7' }), undefined)
  assert.equal(session.play({ type: 'DRINK', cardId: 'hearts-3' }), undefined)
  const retry = session.play(guided[0])
  assert.equal(retry.state.hp, 20)
  assert.equal(retry.state.actions, 1)
  await session.flush()
  assert.deepEqual(JSON.parse(save.mock.calls[0].arguments[1].body).moves, [guided[0]])
})

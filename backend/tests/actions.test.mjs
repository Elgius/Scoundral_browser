import test from 'node:test'
import assert from 'node:assert/strict'
import { tutorialStock } from '../../Frontend/src/cards/economy.ts'
import { opening } from '../src/game.ts'
import { parseCommand, resolve } from '../src/actions.ts'

const deck = opening().initialDeck
const card = id => deck.find(c => c.id === id)
function fixture(ids, changes = {}) {
  return { ...opening().currentState, room: ids.map(card), deck: deck.filter(c => !ids.includes(c.id)), ...changes }
}
function play(state, type, cardId, mode) {
  const before = structuredClone(state)
  const result = resolve(state, { type, cardId, mode })
  assert.deepEqual(state, before)
  assert.ok(!result.error, result.error)
  return result.state
}

test('only accept complete commands without client-supplied outcomes', () => {
  const cmd = { type: 'PURCHASE', mode: 'STORE', cardId: 'offer', version: 0, actionId: crypto.randomUUID() }
  assert.deepEqual(parseCommand(cmd), cmd)
  for (const bad of [{ price: 0 }, { version: -1 }, { version: 1.1 }, { actionId: 'x' },
    { type: 'STORE' }, { type: 'UNKNOWN' }, { mode: 'invalid' }, { cardId: '' }]) {
    assert.equal(parseCommand({ ...cmd, ...bad }), null)
  }
})

test('weapon wear is inclusive, punches preserve wear and remaining cards carry forward', () => {
  let s = fixture(['diamonds-7', 'clubs-9', 'spades-9', 'clubs-11'])
  assert.equal(resolve(s, { type: 'STRIKE', cardId: 'clubs-9' }).error, 'CANNOT_STRIKE')
  s = play(s, 'EQUIP', 'diamonds-7')
  s = play(s, 'STRIKE', 'clubs-9')
  assert.equal(s.hp, 18)
  assert.equal(resolve(s, { type: 'STRIKE', cardId: 'clubs-11' }).error, 'CANNOT_STRIKE')
  s = play(s, 'STRIKE', 'spades-9')
  assert.equal(s.round, 2)
  assert.equal(s.room.length, 4)
  assert.equal(s.room[0].id, 'clubs-11')
  s = play(s, 'PUNCH', 'clubs-11')
  assert.equal(s.limit, 9)
  assert.equal(s.hp, 5)
  assert.equal(s.gold, 29)
})

test('potions cost actions, cap health and reset after escaping', () => {
  let s = fixture(['hearts-5', 'hearts-7', 'clubs-2', 'diamonds-4'], { hp: 19 })
  s = play(s, 'STORE', 'hearts-5')
  assert.equal(resolve(s, { type: 'STORE', cardId: 'hearts-5' }).error, 'INVALID_CARD')
  s = play(s, 'DRINK', 'hearts-5')
  assert.equal(s.bag.length, 0)
  assert.equal(s.hp, 20)
  assert.equal(s.turn, 2)
  assert.equal(resolve(s, { type: 'DRINK', cardId: 'hearts-7' }).error, 'ALREADY_DRANK')
  const next = play(s, 'FLEE')
  assert.deepEqual(next.deck.slice(-3), s.room)
  assert.equal(next.drank, false)
  assert.equal(next.turn, 0)
  assert.equal(next.actions, 3)
  assert.equal(resolve({ ...s, escapes: 0 }, { type: 'FLEE' }).error, 'CANNOT_FLEE')
  assert.equal(resolve({ ...s, deck: [] }, { type: 'FLEE' }).error, 'CANNOT_FLEE')
})

test('shop stock, spending, bag weapons, immediate use and close', () => {
  let s = resolve(fixture(['clubs-2'], { actions: 9, gold: 60 }), { type: 'FLEE' }, () => tutorialStock).state
  assert.equal(s.shopping, true)
  assert.equal(new Set(s.offers.map(o => o.id)).size, 5)
  const [weapon, , potion] = s.offers
  const buy = { type: 'PURCHASE', cardId: weapon.id, mode: 'STORE' }
  assert.equal(resolve({ ...s, gold: 0 }, buy).error, 'INSUFFICIENT_GOLD')
  assert.equal(resolve(s, { type: 'FLEE' }).error, 'SHOP_OPEN')
  assert.equal(play(s, 'CLOSE_SHOP').actions, 10)
  s = play(s, 'PURCHASE', weapon.id, 'STORE')
  assert.equal(s.gold, 60 - weapon.price)
  assert.equal(s.actions, 10)
  assert.equal(resolve(s, buy).error, 'INVALID_OFFER')
  const drink = { type: 'PURCHASE', cardId: potion.id, mode: 'USE' }
  assert.equal(resolve(s, drink).error, 'FULL_HEALTH')
  s = play({ ...s, hp: 5 }, 'PURCHASE', potion.id, 'USE')
  assert.equal(s.hp, 5 + potion.value)
  assert.equal(s.shopping, false)
  assert.equal(s.actions, 11)
  s = play(s, 'EQUIP', weapon.id)
  assert.equal(s.weapon, weapon.value)
  assert.equal(s.bag.length, 0)
  assert.equal(s.gold, 60 - weapon.price - potion.price)
})

test('last card resolves death before victory and never opens the shop', () => {
  for (const hp of [2, 3]) {
    const s = fixture(['clubs-2'], { hp, actions: 9, deck: [] })
    const result = resolve(s, { type: 'PUNCH', cardId: 'clubs-2' })
    assert.equal(result.status, hp === 2 ? 'LOST' : 'WON')
    assert.equal(result.state.gold, hp === 2 ? 0 : 2)
    assert.equal(result.state.shopping, false)
    assert.equal(result.events.at(-1).type, 'GAME_' + result.status)
  }
})

import { lessons } from '../../Frontend/tests/practicePath.ts'
import { finished, practice, teach } from '../src/tutorial.ts'

test('practice accepts the original solution, then accepts a free choice of shop and room actions', () => {
  let state = practice()
  function play(move) {
    const outcome = teach(state, move)
    assert.ok(!outcome.error, JSON.stringify(move))
    state = outcome.state
  }
  assert.equal(teach(state, { type: 'FLEE' }).error, 'FOLLOW_LESSON')
  assert.equal(teach(state, { type: 'EQUIP', cardId: 'diamonds-3' }).error, 'FOLLOW_LESSON')
  for (const lesson of lessons) play(lesson)
  assert.deepEqual([state.round, state.hp, state.gold, state.shopping], [5, 14, 23, true])
  const shop = state
  for (const mode of ['STORE', 'USE', 'SKIP']) {
    state = shop
    if (mode !== 'SKIP') play({ type: 'PURCHASE', cardId: state.offers[0].id, mode })
    if (state.shopping) play({ type: 'CLOSE_SHOP' })
    assert.equal(teach(state, { type: 'FLEE' }).error, 'FOLLOW_LESSON')
    if (mode !== 'USE') play({ type: 'EQUIP', cardId: state.bag[0]?.id ?? 'diamonds-6' })
    play({ type: 'STRIKE', cardId: 'clubs-5' })
    assert.equal(finished(state), false)
    play({ type: 'STRIKE', cardId: 'spades-3' })
    assert.equal(finished(state), true)
    assert.ok(teach(state, { type: 'ABANDON' }).error)
  }
})

test('Grim Reaper removes only a chosen room card without spending an action or scoring a kill', () => {
  const shop = resolve(fixture(['clubs-2', 'spades-14', 'hearts-7', 'diamonds-2'], { actions: 9 }), { type: 'PUNCH', cardId: 'clubs-2' }, () => tutorialStock).state
  const reaper = shop.offers.find(o => o.name === 'Grim Reaper')
  const move = { type: 'REAP', cardId: 'spades-14' }
  const cmd = { ...move, version: 1, actionId: crypto.randomUUID() }
  assert.deepEqual(parseCommand(cmd), cmd)
  assert.equal(resolve(shop, { type: 'PURCHASE', cardId: reaper.id, mode: 'USE' }).error, 'INVALID_OFFER')
  assert.equal(resolve({ ...shop, offers: [] }, move).error, 'INVALID_OFFER')
  assert.equal(resolve(shop, { ...move, cardId: shop.deck[0].id }).error, 'INVALID_CARD')
  const before = { ...shop, gold: 0, drank: true, weapon: 5, limit: 3 }
  const result = resolve(before, move)
  assert.deepEqual(result.events.map(e => e.type), ['CARD_REAPED', 'SHOP_CLOSED'])
  assert.deepEqual(result.state, { ...before, room: before.room.slice(1), shopping: false, offers: [] })
  assert.equal(resolve(result.state, move).error, 'SHOP_CLOSED')
  const next = play(play(result.state, 'STORE', 'hearts-7'), 'EQUIP', 'diamonds-2')
  assert.deepEqual(next.room, before.deck.slice(0, 4))
  const last = resolve({ ...before, room: [card('hearts-7')], deck: [] }, { type: 'REAP', cardId: 'hearts-7' })
  assert.equal(last.status, 'WON')
  assert.equal(last.state.actions, before.actions)
})

test('stored Reaper survives checkout and removes one room card for free even after drinking', () => {
  const shop = resolve(fixture(['hearts-2', 'spades-14', 'clubs-5', 'diamonds-2'], { actions: 9 }), { type: 'DRINK', cardId: 'hearts-2' }, () => tutorialStock).state
  const reaper = shop.offers.find(o => o.effect === 'REAP')
  const stored = play(shop, 'PURCHASE', reaper.id, 'STORE')
  assert.deepEqual(stored, { ...shop, bag: [reaper], offers: shop.offers.filter(o => o !== reaper) })
  const move = { type: 'REAP', cardId: 'spades-14' }
  assert.equal(resolve(stored, move).error, 'INVALID_OFFER')
  const before = play(stored, 'CLOSE_SHOP')
  assert.equal(resolve(before, { ...move, cardId: reaper.id }).error, 'INVALID_CARD')
  const result = resolve(before, move)
  assert.deepEqual(result.events.map(e => e.type), ['CARD_REAPED'])
  assert.deepEqual(result.state, { ...before, bag: [], room: before.room.slice(1) })
  assert.ok(resolve(result.state, { ...move, cardId: 'clubs-5' }).error)
  const last = { ...before, room: before.room.slice(0, 1) }
  assert.equal(resolve({ ...last, deck: [] }, move).status, 'WON')
  assert.deepEqual(resolve(last, move).state.room, before.deck.slice(0, 4))
})

test('Joker commands carry only the effect and distinct target IDs', () => {
  const cmd = { actionId: crypto.randomUUID(), version: 1, type: 'JOKER', effect: 'MIRROR_MAGE', targets: ['clubs-2', 'spades-2'] }
  assert.deepEqual(parseCommand(cmd), cmd)
  for (const bad of [{ effect: 'constructor' }, { targets: [] }, { targets: ['a', 'a'] }, { targets: ['a', 2] },
    { effect: 'ORACLE' }, { price: 0 }, { replacement: 'diamonds-10' }, { random: .9 }]) {
    assert.equal(parseCommand({ ...cmd, ...bad }), null)
  }
})

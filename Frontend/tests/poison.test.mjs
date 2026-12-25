import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from '../src/cards/engine.ts'
import { attackPreview, guide } from '../src/cards/guide.ts'
import { coaching, rehearse } from '../src/cards/review.ts'
import { opening, publicGame, rememberRoom } from '../../backend/src/game.ts'

const monster = { id: 'clubs-4', suit: 'clubs', monster: true, value: 4, poison: 2 }
const health = { id: 'hearts-5', suit: 'hearts', monster: false, value: 5, potionType: 'health' }
const cure = { ...health, id: 'hearts-2', value: 2, potionType: 'antidote' }
const weapon = { id: 'diamonds-5', suit: 'diamonds', monster: false, value: 5 }
const base = { ...opening('green').currentState, room: [monster, health, cure, weapon], deck: [monster], hp: 15 }
function play(state, type, card, mode) {
  const result = resolve(state, { type, cardId: card?.id, mode })
  assert.ok(!result.error, result.error)
  return result.state
}

test('only a damaging hit applies venom and existing poison ticks before a stronger dose', () => {
  assert.equal(play({ ...base, weapon: 4 }, 'STRIKE', monster).poison, 0)
  for (const poison of [0, 1, 2, 3]) {
    for (const type of ['STRIKE', 'PUNCH']) {
      const state = { ...base, poison, weapon: 3 }
      const hit = play(state, type, monster)
      assert.equal(hit.hp, 15 - (type === 'STRIKE' ? 1 : 4) - poison)
      assert.equal(hit.poison, Math.max(2, poison))
      const preview = attackPreview(state, 4, type === 'STRIKE' ? 'Strike' : 'Punch')
      assert.equal(preview.hp, hit.hp)
      assert.equal(preview.gold, hit.gold)
      assert.equal(play(hit, 'EQUIP', weapon).hp, hit.hp - hit.poison)
    }
  }
})

test('drink limits are independent across room and bag in both orders, then reset', () => {
  for (const [first, second] of [[health, cure], [cure, health]]) {
    const spare = { ...first, id: 'spare' }
    const start = { ...base, poison: 3, room: [monster, first, weapon], bag: [second, spare] }
    const one = play(start, 'DRINK', first)
    assert.equal(one.hp, first === cure ? 15 : 17)
    assert.equal(resolve(one, { type: 'DRINK', cardId: spare.id }).error,
      first === cure ? 'ALREADY_CURED' : 'ALREADY_DRANK')
    const two = play(one, 'DRINK', second)
    assert.ok(two.drank && two.drankAntidote)
    assert.equal(two.poison, 0)
    assert.equal(two.hp, first === cure ? 20 : 17)
    const next = play(two, 'PUNCH', monster)
    assert.equal(next.round, 2)
    assert.equal(next.poison, 2)
    assert.ok(!next.drank && !next.drankAntidote)
  }
})

test('an antidote can be stored while healthy and saves a player at one HP', () => {
  assert.equal(resolve(base, { type: 'DRINK', cardId: cure.id }).error, 'NOT_POISONED')
  const stored = play(base, 'STORE', cure)
  const saved = play({ ...stored, hp: 1, poison: 3 }, 'DRINK', cure)
  assert.equal(saved.hp, 1)
  assert.equal(saved.poison, 0)
  assert.equal(saved.bag.length, 0)
})

test('escapes, storage and shop use spend actions, free shop and Joker moves do not', () => {
  const state = { ...base, poison: 2, drank: true, drankAntidote: true }
  const fled = play(state, 'FLEE')
  assert.equal(fled.hp, 13)
  assert.equal(fled.poison, 2)
  assert.ok(!fled.drank && !fled.drankAntidote)
  const offer = { ...health, id: 'shop', price: 2 }
  const shop = { ...state, shopping: true, offers: [offer], gold: 10 }
  assert.equal(play(shop, 'CLOSE_SHOP').hp, 15)
  assert.equal(play(shop, 'PURCHASE', offer, 'STORE').hp, 15)
  assert.equal(resolve(shop, { type: 'PURCHASE', cardId: offer.id, mode: 'USE' }).error, 'ALREADY_DRANK')
  assert.equal(play({ ...shop, drank: false }, 'PURCHASE', offer, 'USE').hp, 18)
  assert.equal(play({ ...state, bag: [{ effect: 'REAP' }] }, 'REAP', monster).hp, 15)
  assert.equal(play({ ...state, actions: 9 }, 'STORE', cure).hp, 13)
})

test('a lethal tick takes priority over victory and survives saving, review and practice', () => {
  for (const type of ['FLEE', 'EQUIP', 'PUNCH']) {
    const card = type === 'PUNCH' ? monster : weapon
    const state = { ...base, hp: type === 'PUNCH' ? 5 : 1, poison: 3, room: [card], deck: type === 'FLEE' ? [monster] : [] }
    const move = type === 'FLEE' ? { type } : { type, cardId: card.id }
    const result = resolve(state, move)
    assert.equal(result.status, 'LOST')
    assert.equal(result.events.find(e => e.type === 'POISON_DAMAGE').payload.damage, 1)
    const saved = rememberRoom(state, result.state, move)
    const game = publicGame({ currentState: saved, status: 'LOST', playingDeck: 'green' })
    assert.equal(game.state.poisonDeath, true)
    assert.equal(game.review.start.poison, 3)
    assert.match(coaching(game.review), /Poison/)
    assert.equal(rehearse(game.review.start, move, []).status, 'LOST')
    assert.ok(!guide(game.review.start).flee)
  }
})

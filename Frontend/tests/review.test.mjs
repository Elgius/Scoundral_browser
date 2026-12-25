import test from 'node:test'
import assert from 'node:assert/strict'
import { practice } from '../../backend/src/tutorial.ts'
import { publicGame, rememberRoom } from '../../backend/src/game.ts'
import { resolve } from '../src/cards/engine.ts'
import { stockShop, tutorialStock } from '../src/cards/economy.ts'
import { coaching, rehearse } from '../src/cards/review.ts'

const initial = () => ({ ...practice(), nextStock: tutorialStock, hp: 5 })
function advance(previous, move) {
  const next = resolve(previous, move, () => previous.nextStock)
  assert.ok(!next.error)
  return JSON.parse(JSON.stringify(rememberRoom(previous, { ...next.state,
    nextStock: next.state.shopping ? stockShop(() => .9) : previous.nextStock }, move)))
}
const equip = { type: 'EQUIP', cardId: 'diamonds-4' }
const lethal = { type: 'PUNCH', cardId: 'clubs-7' }

test('review preserves the deal across saves and only exposes visible cards on loss', () => {
  const armed = advance(initial(), equip)
  assert.equal(publicGame({ status: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), currentState: armed }).review, undefined)
  const lost = advance(armed, lethal)
  const { review } = publicGame({ status: 'LOST', currentState: lost })
  assert.equal(review.start.room.length, 4)
  assert.equal(review.before.room.length, 3)
  assert.equal(review.before.weapon, 4)
  assert.ok(!('deck' in review.start) && !('deck' in review.before))
  assert.match(coaching(review), /left you with 2 HP/)
  const original = structuredClone(review)
  const first = rehearse(review.start, equip, review.stock)
  const second = rehearse(first.state, { type: 'STRIKE', cardId: 'clubs-7' }, review.stock)
  const third = rehearse(second.state, { type: 'DRINK', cardId: 'hearts-3' }, review.stock)
  assert.equal(third.status, 'WON')
  assert.equal(third.state.hp, 5)
  assert.equal(rehearse(review.start, lethal, review.stock).status, 'LOST')
  assert.equal(rehearse(review.start, { type: 'FLEE' }, review.stock).status, 'WON')
  assert.deepEqual(review, original)
})

test('a new room resets review even when the previous room was escaped', () => {
  const next = advance(advance(initial(), equip), { type: 'FLEE' })
  assert.equal(next.roomStart.round, 2)
  assert.equal(next.roomStart.escapes, 2)
  assert.equal(next.roomStart.weapon, 4)
  assert.deepEqual(next.roomStart.room, next.room)
  assert.ok(!('roomStart' in next.roomStart))
})

test('replay restores the same shop even after a new stock was generated', () => {
  const shop = advance({ ...initial(), actions: 9 }, equip)
  const lost = advance(advance(shop, { type: 'CLOSE_SHOP' }), lethal)
  const { start, stock } = lost.review
  assert.deepEqual(rehearse(start, equip, stock).state.offers, shop.offers)
})

test('coaching only recommends available escapes or potions', () => {
  const { review } = advance(initial(), lethal)
  assert.match(coaching(review), /restore 3 HP/)
  review.before.drank = true
  review.before.room = review.before.room.filter(c => c.suit !== 'diamonds')
  assert.match(coaching(review), /3 escapes left/)
  review.before.remainingCards = 0
  assert.doesNotMatch(coaching(review), /escapes left/)
})

test('older mid-room saves retry from their available checkpoint', () => {
  const saved = resolve(initial(), equip).state
  const { review } = advance(saved, lethal)
  assert.equal(review.start.turn, 1)
  assert.equal(review.start.weapon, 4)
  assert.deepEqual(review.start.room, saved.room)
  assert.equal(publicGame({ status: 'LOST', currentState: saved }).review, undefined)
})

test('coaching recommends a stored Reaper and only promises victory on the last card', () => {
  const shop = advance({ ...initial(), actions: 9 }, equip)
  const cardId = shop.offers.find(card => card.effect === 'REAP').id
  const stored = advance(shop, { type: 'PURCHASE', cardId, mode: 'STORE' })
  const ready = advance(stored, { type: 'CLOSE_SHOP' })
  const { review } = advance(ready, lethal)
  assert.match(coaching(review), /Grim Reaper Joker in your bag.*7 of clubs.*kept all 5 HP/)
  const last = { ...ready, room: ready.room.filter(card => card.id === lethal.cardId), deck: [] }
  assert.match(coaching(advance(last, lethal).review), /won the run/)
  assert.equal(resolve(last, { ...lethal, type: 'REAP' }).status, 'WON')
})

test('coaching suggests a different target for a Reaper spent earlier in the room', () => {
  const shop = advance({ ...initial(), actions: 9 }, equip)
  const reaper = shop.offers.find(card => card.effect === 'REAP')
  const spent = advance({ ...initial(), bag: [reaper] }, { type: 'REAP', cardId: 'spades-8' })
  assert.match(coaching(advance(spent, lethal).review), /started this room.*Grim Reaper Joker.*7 of clubs/)
})

test('coaching only suggests shop Reapers actually offered before the fatal move', () => {
  const nearShop = { ...initial(), actions: 9 }
  assert.doesNotMatch(coaching(advance(nearShop, lethal).review), /Reaper/)
  const shop = advance(nearShop, equip)
  const close = { type: 'CLOSE_SHOP' }
  const { review } = advance(advance(shop, close), lethal)
  assert.match(coaching(review), /Use now.*Grim Reaper Joker.*7 of clubs.*stored/)
  const checkpoint = { ...shop, roomStart: undefined, roomStock: undefined }
  assert.match(coaching(advance(advance(checkpoint, close), lethal).review), /Use now/)
  checkpoint.offers = checkpoint.offers.filter(card => !card.effect)
  assert.doesNotMatch(coaching(advance(advance(checkpoint, close), lethal).review), /Reaper/)
})

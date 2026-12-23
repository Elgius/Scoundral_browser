import test from 'node:test'
import assert from 'node:assert/strict'
import { slots } from '../src/cards/positions.ts'
import { cardBadge } from '../src/cards/guide.ts'

const cards = ['diamonds-4', 'clubs-7', 'hearts-3', 'spades-8'].map(id => {
  const [suit, rank] = id.split('-')
  return { id, suit, value: Number(rank), monster: suit === 'clubs' || suit === 'spades' }
})
const order = cards.map(c => c.id)

test('any sequence of removals leaves surviving cards in their original slots', () => {
  for (let mask = 0; mask < 16; mask++) {
    const room = cards.filter((_, index) => mask & (1 << index))
    const positions = slots(order, room)
    assert.equal(positions.length, 4)
    for (const [i, card] of cards.entries()) {
      assert.equal(positions[i], room.includes(card) ? card : undefined)
    }
  }
})

test('the next deal moves a carried card and resets slots, including short final hands', () => {
  const next = [cards[3], { ...cards[1], id: 'clubs-6', value: 6 }]
  assert.deepEqual(slots(order, next), [...next, undefined, undefined])
  assert.deepEqual(slots([cards[3].id], [cards[3]]), [cards[3], undefined, undefined, undefined])
})

test('last-action glow does not suppress lock or weapon predictions', () => {
  const state = { turn: 2, weapon: 4, limit: null }
  assert.equal(cardBadge(state, cards[3], cards[0]), '−4 HP')
  assert.equal(cardBadge(state, cards[3], cards[1]), 'Locks on strike')
  assert.equal(cardBadge(state, cards[3], cards[2]), 'Stays')
})

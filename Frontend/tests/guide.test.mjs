import assert from 'node:assert/strict'
import test from 'node:test'
import { attackPreview, cardBadge, guide } from '../src/cards/guide.ts'
import { resolve } from '../src/cards/engine.ts'

function face(value, suit = 'clubs') {
  return { id: suit + '-' + value, suit, value, monster: suit === 'clubs' }
}

const board = {
  room: [face(10), face(12), face(11), face(5)], bag: [], remainingCards: 40,
  hp: 20, weapon: 0, limit: null, drank: false, escapes: 3, gold: 0,
  turn: 0, round: 1, actions: 0, shopping: false, offers: [],
}

test('flee guidance considers survival, available escapes, the bag and upcoming shops', () => {
  assert.equal(guide(board).flee, true)
  for (const change of [{ escapes: 0 }, { remainingCards: 0 }, { actions: 9 },
    { bag: [face(10, 'diamonds')] }, { weapon: 6 }]) {
    assert.ok(!guide({ ...board, ...change }).flee)
  }
  assert.equal(guide({ ...board, bag: [face(10, 'hearts')], drank: true }).flee, true)
  assert.ok(!guide({ ...board, bag: [face(10, 'hearts')] }).flee)
})

test('damage, gold and limits match resolved combat including fatal and illegal moves', () => {
  for (const hp of [3, 7, 20]) for (const limit of [null, 4, 5]) {
    const state = { ...board, hp, limit, weapon: 4 }
    for (const action of ['Strike', 'Punch']) {
      const preview = attackPreview(state, 5, action)
      const result = resolve({ ...state, deck: [] }, { type: action.toUpperCase(), cardId: 'clubs-5' })
      if ('error' in result) assert.equal(preview, null)
      else {
        assert.equal(preview.hp, result.state.hp)
        assert.equal(preview.gold, result.state.gold)
        assert.equal(preview.limit, result.state.limit ?? Infinity)
      }
    }
  }
})

test('badges distinguish weapon protection, new restrictions and carried cards', () => {
  const state = { ...board, weapon: 6, limit: 10 }
  assert.equal(cardBadge(state, face(5), face(7, 'diamonds')), 'Blocked')
  assert.equal(cardBadge(state, face(10), face(7, 'diamonds')), '−3 HP')
  assert.equal(cardBadge(state, face(10), face(5)), 'Locks on strike')
  assert.equal(cardBadge(state, face(12), face(5)), 'No strike')
  assert.equal(cardBadge({ ...state, turn: 2 }, face(12), face(5)), 'Stays')
  assert.equal(cardBadge(state, face(5), face(5)), undefined)
})

test('hidden poison never changes hints before combat', () => {
  const state = { ...board, hp: 9, room: [face(2), face(3), face(2, 'spades'), face(3, 'spades')].map(c => ({ ...c, monster: true })) }
  assert.ok(!guide(state).flee)
  assert.deepEqual(guide({ ...state, room: state.room.map(c => ({ ...c, poison: 3 })) }), guide(state))
})

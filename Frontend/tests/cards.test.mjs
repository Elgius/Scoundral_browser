import test from 'node:test'
import assert from 'node:assert/strict'
import { equip, fight, flee, FLEE_LIMIT, weaponWarning } from '../src/cards/combat.ts'

test('weapon strength stays constant and the last strike sets an inclusive limit', () => {
  const fresh = { hp: 20, ...equip(7) }
  const king = fight(fresh, 13, 'Strike')
  assert.deepEqual(king, { hp: 14, weapon: 7, limit: 13 })
  const equal = fight(king, 13, 'Strike')
  assert.equal(equal.hp, 8)
  const lower = fight(equal, 6, 'Strike')
  assert.deepEqual(lower, { hp: 8, weapon: 7, limit: 6 })
  assert.equal(fight(lower, 7, 'Strike'), null)
  const bare = fight(lower, 7, 'Punch')
  assert.deepEqual(bare, { hp: 1, weapon: 7, limit: 6 })
  assert.equal(fight({ ...bare, ...equip(5) }, 9, 'Strike').limit, 9)
})

test('replacement warnings use the lower of weapon power and wear limit', () => {
  assert.equal(weaponWarning(equip(0), 2), null)
  assert.equal(weaponWarning(equip(7), 8), null)
  assert.match(weaponWarning(equip(7), 6), /block up to 7 damage/)
  const worn = { weapon: 10, limit: 3 }
  assert.equal(weaponWarning(worn, 6), null)
  assert.equal(weaponWarning(worn, 3), null)
  assert.match(weaponWarning(worn, 2), /block up to 3/)
  const strongerLimit = { weapon: 5, limit: 9 }
  assert.equal(weaponWarning(strongerLimit, 7), null)
  assert.match(weaponWarning(strongerLimit, 4), /block up to 5/)
})

test('mid-room escapes carry over the budget and stop at three per run', () => {
  const initial = { room: [1, 2], deck: [3, 4, 5, 6, 7], escapes: FLEE_LIMIT }
  const next = flee(initial)
  assert.deepEqual(next, { room: [3, 4, 5, 6], deck: [7, 1, 2], escapes: 2 })
  const second = flee(next)
  assert.deepEqual(second, { room: [7, 1, 2, 3], deck: [4, 5, 6], escapes: 1 })
  const third = flee(second)
  assert.equal(third.escapes, 0)
  assert.equal(flee(third), null)
  assert.equal(flee({ ...initial, deck: [] }), null)
  assert.equal(initial.escapes, 3)
})

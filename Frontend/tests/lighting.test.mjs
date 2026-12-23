import test from 'node:test'
import assert from 'node:assert/strict'
import { lighting } from '../src/cards/lighting.ts'

const enemies = [{ monster: true }, { monster: true }]
const base = { hp: 11, room: enemies, weapon: 4, limit: 6, remainingCards: 12 }
const active = changes => lighting({ ...base, ...changes }, 'ACTIVE')

test('danger requires a nonempty all-enemy hand below 60% HP and a limit below 7 or no weapon', () => {
  assert.ok(active({}).danger)
  assert.ok(active({ weapon: 0, limit: null }).danger)
  for (const changes of [{ hp: 12 }, { limit: 7 }, { limit: null }, { room: [] },
    { room: [...enemies, { monster: false }] }]) {
    assert.equal(active(changes).danger, false)
  }
})

test('a forced escape can warn at full health and the light clears when an escape is no longer required', () => {
  const healthy = { ...base, hp: 20 }
  assert.ok(lighting(healthy, 'ACTIVE', true).danger)
  assert.equal(lighting(healthy, 'ACTIVE', false).danger, false)
})

test('health, final deck and end states have independent lighting thresholds', () => {
  assert.equal(active({ hp: 10 }).health, 'normal')
  assert.equal(active({ hp: 9 }).health, 'low')
  assert.equal(active({ hp: 5 }).health, 'low')
  assert.equal(active({ hp: 4 }).health, 'critical')
  assert.equal(active({ remainingCards: 0 }).final, true)
  for (const [status, outcome] of [['WON', 'victory'], ['LOST', 'defeat'], ['EXPIRED', undefined]]) {
    assert.deepEqual(lighting({ ...base, hp: 0, remainingCards: 0 }, status, true),
      { danger: false, health: 'normal', final: false, outcome })
  }
})

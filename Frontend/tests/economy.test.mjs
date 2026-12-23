import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceRun, stockShop } from '../src/cards/economy.ts'

test('gold accumulates and the shop opens every fifth action across rooms', () => {
  let run = { actions: 0, gold: 0 }
  for (const reward of [2, 13, 0, 0, 14, 0, 0, 0, 0, 0]) {
    run = advanceRun(run, reward, false)
    assert.equal(run.shopping, [5, 10].includes(run.actions))
  }
  assert.equal(run.gold, 29)
})

test('a run ending on a shop turn skips the shop', () => {
  assert.deepEqual(advanceRun({ actions: 4, gold: 10 }, 3, true),
    { actions: 5, gold: 13, shopping: false })
})

test('each visit offers two distinct weapons and two distinct potions at double rank', () => {
  for (let i = 0; i < 50; i++) {
    const stock = stockShop()
    assert.deepEqual(stock.map(card => card.suit), ['diamonds', 'diamonds', 'hearts', 'hearts'])
    assert.equal(new Set(stock.map(card => card.value)).size, 4)
    for (const card of stock) {
      const min = card.suit === 'hearts' ? 5 : 11
      assert.ok(card.value >= min && card.value <= min + 3)
      assert.equal(card.price, 2 * card.value)
    }
  }
})

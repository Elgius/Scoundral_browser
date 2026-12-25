import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceRun, stockShop, shopProgress } from '../src/cards/economy.ts'

test('gold accumulates and the shop opens after progressively longer waits', () => {
  let run = { actions: 0, gold: 0 }
  for (const reward of [2, 13, 0, 0, 14, ...Array(65).fill(0)]) {
    run = advanceRun(run, reward, false)
    assert.equal(run.shopping, [10, 25, 45, 70].includes(run.actions))
  }
  assert.equal(run.gold, 29)
})

test('the countdown resets after each visit', () => {
  for (const [start, interval] of [[0, 10], [10, 15], [25, 20], [45, 25]]) {
    for (let elapsed = 0; elapsed < interval; elapsed++) {
      assert.deepEqual(shopProgress(start + elapsed), { interval, remaining: interval - elapsed })
    }
  }
})

test('a run ending on a shop turn skips the shop', () => {
  assert.deepEqual(advanceRun({ actions: 9, gold: 10 }, 3, true),
    { actions: 10, gold: 13, shopping: false })
})

test('each visit offers two distinct weapons and two distinct potions at double rank', () => {
  for (let i = 0; i < 50; i++) {
    const stock = stockShop()
    assert.deepEqual(stock.pop(), { name: 'Grim Reaper', effect: 'REAP', suit: 'spades', price: 0, index: 0, value: 0 })
    assert.deepEqual(stock.map(card => card.suit), ['diamonds', 'diamonds', 'hearts', 'hearts'])
    assert.equal(new Set(stock.map(card => card.value)).size, 4)
    for (const card of stock) {
      const min = card.suit === 'hearts' ? 5 : 11
      assert.ok(card.value >= min && card.value <= min + 3)
      assert.equal(card.price, 2 * card.value)
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceRun, jokerCatalog, stockShop, shopProgress } from '../src/cards/economy.ts'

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

test('shop sizes have equal ranges and cards are drawn without replacement', () => {
  for (const count of [2, 3, 4, 5]) {
    for (const offset of [0, .9999]) {
      const stock = stockShop(() => (count - 2 + offset) / 4)
      assert.equal(stock.length, count)
      assert.equal(new Set(stock.map(card => card.name)).size, count)
    }
  }
  assert.ok(stockShop(() => 0).every(card => card.suit === 'diamonds'))
  assert.ok(stockShop(() => .9999).every(card => card.effect))
})

test('weapons and potions cost double their rank', () => {
  for (const card of jokerCatalog.filter(card => !card.effect)) {
    const min = card.suit === 'hearts' ? 5 : 11
    assert.ok(card.value >= min && card.value <= min + 3)
    assert.equal(card.price, 2 * card.value)
  }
})

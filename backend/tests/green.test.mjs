import test from 'node:test'
import assert from 'node:assert/strict'
import { opening, publicGame } from '../src/game.ts'

test('Original remains the default without Green attributes', () => {
  const run = opening()
  assert.equal(run.playingDeck, 'original')
  assert.equal(run.initialDeck.length, 44)
  assert.ok(run.initialDeck.every(c => !('poison' in c || 'potionType' in c)))
})

test('Green runs preserve the original ranks and save the random assignments', () => {
  const ids = opening().initialDeck.map(c => c.id).sort()
  for (let i = 0; i < 32; i++) {
    const run = opening('green')
    const deck = run.initialDeck
    assert.deepEqual(deck.map(c => c.id).sort(), ids)
    assert.deepEqual([...run.currentState.room, ...run.currentState.deck], deck)
    const cures = deck.filter(c => c.potionType === 'antidote').length
    assert.ok(cures >= 2 && cures <= 5)
    for (const card of deck) {
      if (card.poison !== undefined) assert.ok(card.monster && [1, 2, 3].includes(card.poison))
      if (card.suit === 'hearts') assert.ok(['health','antidote'].includes(card.potionType))
      else assert.equal(card.potionType, undefined)
    }
    const saved = publicGame({ ...JSON.parse(JSON.stringify(run)), status: 'ACTIVE', expiresAt: new Date(Date.now()+60000) })
    assert.equal(saved.playingDeck, 'green')
    assert.deepEqual(saved.state.room, deck.slice(0,4))
    assert.deepEqual(saved.upcoming, deck.slice(4,4+saved.upcoming.length))
  }
})

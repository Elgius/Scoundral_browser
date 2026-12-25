import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve, actionLimit } from '../src/cards/engine.ts'
import { jokerCatalog, stockShop } from '../src/cards/economy.ts'

const card = (suit, value) => ({ suit, value, id: suit + '-' + value, monster: ['clubs', 'spades'].includes(suit) })
const specials = jokerCatalog.filter(c => c.effect).map(c => ({ ...c, id: c.effect, monster: false }))
const start = () => ({
  room: [card('clubs', 14), card('spades', 12), card('diamonds', 8), card('hearts', 6)],
  deck: [2, 3, 4, 5, 6].map(n => card('clubs', n)), bag: specials,
  shopping: false, turn: 0, round: 1, actions: 2, gold: 35, hp: 12, weapon: 8, limit: 4, drank: false, escapes: 1,
})
const use = (state, effect, targets = [], random = () => .5) =>
  resolve(state, { type: 'JOKER', effect, targets }, undefined, random)
const pair = ['clubs-14', 'spades-12']
test('each special has one equal share of the fifth slot', () => {
  specials.forEach(({effect}, i) => {
    const stock = stockShop(() => (i + .5) / specials.length)
    assert.deepEqual(stock.filter(c => c.effect).map(c => c.effect), [effect])
  })
})
for (const { effect, id, price } of specials) {
  test(effect + ' works from shop and inventory without spending a turn', () => {
    const targets = effect === 'MIRROR_MAGE' ? pair : ['REAP','IMPOSTOR','TRICKSTER'].includes(effect) ? [pair[0]] : []
    const shop = { ...start(), bag: [], shopping: true, offers: specials }
    const stored = resolve(shop, { type: 'PURCHASE', cardId: id, mode: 'STORE' }).state
    const bag = resolve(stored, { type: 'CLOSE_SHOP' }).state
    const result = use(bag, effect, targets).state
    const immediate = use(shop, effect, targets)
    assert.deepEqual(result, immediate.state)
    assert.equal(immediate.events.filter(e => e.type === 'ITEM_PURCHASED').length, price ? 1 : 0)
    assert.equal(result.gold, shop.gold - price)
    if (price) assert.equal(use({ ...shop, gold: price - 1 }, effect, targets).error, 'INSUFFICIENT_GOLD')
    assert.deepEqual(result.bag, [])
    for (const key of ['turn','actions','hp','gold','shopping','weapon']) assert.equal(result[key], bag[key])
    assert.ok(use(result, effect, targets).error)
  })
}
test('extra action lasts through turn three and expires on advance or escape', () => {
  const state = use({ ...start(), turn: 2, drank: true }, 'TIME_THIEF').state
  assert.equal(actionLimit(state), 4)
  assert.ok(use({ ...state, bag: specials }, 'TIME_THIEF').error)
  assert.equal(actionLimit(resolve(state, { type: 'FLEE' }).state), 3)
  const third = resolve(state, { type: 'EQUIP', cardId: 'diamonds-8' }).state
  assert.equal(third.turn, 3)
  assert.equal(third.drank, true)
  const fourth = resolve(third, { type: 'STRIKE', cardId: pair[1] }).state
  assert.equal(fourth.round, 2)
  assert.equal(actionLimit(fourth), 3)
})
test('swap exchanges the exact slots and Oracle previews without mutations', () => {
  const s = start()
  const next = use(s, 'TRICKSTER', ['hearts-6']).state
  assert.equal(next.room[3], s.deck[2])
  assert.equal(next.deck[2], s.room[3])
  for (const deck of [next.deck, next.deck.slice(0, 2)]) {
    const result = use({ ...next, deck }, 'ORACLE')
    assert.deepEqual(result.events[0].payload.cards, deck.slice(0, 4))
    assert.equal(result.state.deck, deck)
  }
  assert.deepEqual(s, start())
  assert.ok(use({ ...s, deck: [] }, 'ORACLE').error)
  assert.ok(use({ ...s, deck: [] }, 'TRICKSTER', [pair[0]]).error)
})
test('duel handles ties, rank one and reduced rewards', () => {
  for (const value of [12, 13, 14]) {
    const s = start()
    s.room[1].value = value
    const next = use(s, 'MIRROR_MAGE', pair.toReversed()).state
    assert.equal(next.limit, 4)
    if (value === 14) assert.equal(next.room.length, 2)
    else {
      assert.deepEqual(next.room[0], { ...s.room[0], value: 14 - value })
      assert.equal(resolve(next, { type: 'STRIKE', cardId: pair[0] }).state.gold, s.gold + 14 - value)
    }
  }
  for (const targets of [[pair[0]], [pair[0],pair[0]], [pair[0],'hearts-6']]) assert.ok(use(start(), 'MIRROR_MAGE', targets).error)
})
test('repair permits high strikes and requires wear', () => {
  const next = use(start(), 'BLACKSMITH').state
  assert.equal(next.limit, null)
  assert.equal(resolve(next, { type: 'STRIKE', cardId: pair[0] }).state.hp, 6)
  for (const options of [{ weapon: 0 }, { limit: null }]) assert.ok(use({ ...start(), ...options }, 'BLACKSMITH').error)
})
test('transformation leaves the draw pile intact and creates playable items', () => {
  for (const roll of [0, .999]) {
    const s = start()
    const next = use(s, 'IMPOSTOR', [pair[0]], () => roll).state
    const item = next.room[0]
    assert.equal(item.value, roll ? 10 : 2)
    assert.equal(next.deck, s.deck)
    assert.equal(resolve(next, { type: roll ? 'DRINK' : 'EQUIP', cardId: item.id }).state.turn, 1)
  }
  assert.ok(use(start(), 'IMPOSTOR', ['hearts-6']).error)
})

import { rememberRoom, publicGame } from '../../backend/src/game.ts'
import { rehearse } from '../src/cards/review.ts'

test('a lost room replays deep swaps, transformations, preview and fourth action across saves', () => {
  let state = { ...start(), hp: 1 }
  const moves = [
    { type: 'JOKER', effect: 'TIME_THIEF', targets: [] },
    { type: 'JOKER', effect: 'TRICKSTER', targets: ['hearts-6'] },
    { type: 'JOKER', effect: 'IMPOSTOR', targets: [pair[0]] },
    { type: 'JOKER', effect: 'ORACLE', targets: [] },
  ]
  function advance(move) {
    const result = resolve(state, move, undefined, () => .99)
    assert.ok(result.state)
    state = JSON.parse(JSON.stringify(rememberRoom(state, result.state, move)))
  }
  for (const move of moves) advance(move)
  const game = publicGame({ currentState: state, status: 'ACTIVE', expiresAt: new Date(Date.now() + 60000) })
  assert.equal(game.state.extraAction, true)
  assert.deepEqual(game.state.reveal, state.deck.slice(0, 4))
  assert.ok(!('roomJokers' in game.state))
  advance({ type: 'PUNCH', cardId: pair[1] })
  const { start: initial, before, stock } = state.review
  for (let i = 0; i < 2; i++) {
    const replay = moves.reduce((board, move) => rehearse(board, move, stock).state, initial)
    assert.deepEqual(replay.room, before.room)
    assert.deepEqual(replay.reveal, before.reveal)
    assert.equal(replay.extraAction, true)
  }
})

test('a duel can clear a room or end the game without a kill event', () => {
  const room = [card('clubs', 5), card('spades', 5)]
  for (const deck of [[], start().deck]) {
    const result = use({ ...start(), room, deck }, 'MIRROR_MAGE', room.map(c => c.id))
    assert.equal(result.status, deck.length ? 'ACTIVE' : 'WON')
    assert.equal(result.state.room.length, deck.length ? 4 : 0)
    assert.ok(!result.events.some(e => e.type === 'MONSTER_ATTACKED'))
  }
})

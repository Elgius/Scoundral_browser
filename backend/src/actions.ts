import { fight, flee } from '../../Frontend/src/cards/combat.ts'
import { advanceRun, stockShop } from '../../Frontend/src/cards/economy.ts'
import type { Card, GameState } from './game'
import type { Prisma } from './generated/prisma/client'

type Move =
  | { type: 'STRIKE' | 'PUNCH' | 'DRINK' | 'STORE' | 'EQUIP', cardId: string }
  | { type: 'PURCHASE', cardId: string, mode: 'STORE' | 'USE' }
  | { type: 'FLEE' | 'CLOSE_SHOP' | 'ABANDON' }
type Command = Move & { actionId: string, version: number }

export function parseCommand(input: unknown): Command | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const { actionId, version, type, cardId, mode } = input as Record<string, unknown>
  if (typeof actionId !== 'string' || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(actionId)
    || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null
  const size = Object.keys(input).length
  if (type === 'FLEE' || type === 'CLOSE_SHOP' || type === 'ABANDON') {
    return size === 3 ? { actionId, version, type } : null
  }
  if (typeof cardId !== 'string' || !cardId || cardId.length > 80) return null
  if (type === 'PURCHASE' && size === 5 && (mode === 'STORE' || mode === 'USE')) {
    return { actionId, version, type, cardId, mode }
  }
  if (size === 4 && (type === 'DRINK' || type === 'EQUIP' || type === 'STORE' || type === 'STRIKE' || type === 'PUNCH')) {
    return { actionId, version, type, cardId }
  }
  return null
}

type Event = { type: string, roomNumber: number, payload: Prisma.InputJsonObject }
type Outcome = { state: GameState, events: Event[], status: 'ACTIVE' | 'LOST' | 'WON' | 'ABANDONED' }

export function resolve(state: GameState, move: Move, shop = stockShop): Outcome | { error: string } {
  const s = { ...state, offers: state.offers ?? [] }
  const events: Event[] = []
  function emit(type: string, payload: Prisma.InputJsonObject = {}) {
    events.push({ type, roomNumber: s.round, payload })
  }
  const active = { state: s, events, status: 'ACTIVE' as const }
  if (move.type === 'ABANDON') {
    emit('GAME_ABANDONED')
    return { state: s, events, status: 'ABANDONED' }
  }
  if (s.shopping !== (move.type === 'PURCHASE' || move.type === 'CLOSE_SHOP')) {
    return { error: s.shopping ? 'SHOP_OPEN' : 'SHOP_CLOSED' }
  }
  function closeShop() {
    s.shopping = false
    s.offers = []
    emit('SHOP_CLOSED')
  }
  if (move.type === 'CLOSE_SHOP') {
    closeShop()
    return active
  }

  let reward = 0
  if (move.type === 'FLEE') {
    const next = flee(s)
    if (!next) return { error: 'CANNOT_FLEE' }
    emit('ROOM_ESCAPED', { escapes: next.escapes, returned: s.room })
    Object.assign(s, next)
  } else if ('cardId' in move) {
    let card: Card
    let use: 'STRIKE' | 'PUNCH' | 'EQUIP' | 'DRINK' | 'STORE'
    if (move.type === 'PURCHASE') {
      const offer = s.offers.find(item => item.id === move.cardId)
      if (!offer) return { error: 'INVALID_OFFER' }
      if (s.gold < offer.price) return { error: 'INSUFFICIENT_GOLD' }
      s.gold -= offer.price
      s.offers = s.offers.filter(item => item.id !== offer.id)
      emit('ITEM_PURCHASED', { offer, mode: move.mode, gold: s.gold })
      if (move.mode === 'STORE') {
        s.bag = [...s.bag, offer]
        if (!s.offers.length) closeShop()
        return active
      }
      if (offer.suit === 'hearts' && s.hp === 20) return { error: 'FULL_HEALTH' }
      closeShop()
      card = offer
      use = offer.suit === 'hearts' ? 'DRINK' : 'EQUIP'
    } else {
      const target = s.room.find(c => c.id === move.cardId) ?? s.bag.find(c => c.id === move.cardId)
      if (!target || (move.type === 'STORE' && !s.room.includes(target))) return { error: 'INVALID_CARD' }
      card = target
      use = move.type
      s.room = s.room.filter(c => c !== target)
      s.bag = s.bag.filter(c => c !== target)
    }

    switch (use) {
      case 'STRIKE':
      case 'PUNCH': {
        if (!card.monster) return { error: 'NOT_MONSTER' }
        const result = fight({ ...s, limit: s.limit ?? Infinity }, card.value, use === 'STRIKE' ? 'Strike' : 'Punch')
        if (!result) return { error: 'CANNOT_STRIKE' }
        s.hp = Math.max(0, result.hp)
        if (use === 'STRIKE') s.limit = result.limit
        if (s.hp > 0) reward = card.value
        emit('MONSTER_ATTACKED', { card, use, damage: state.hp - s.hp, hp: s.hp, limit: s.limit, reward })
        break
      }
      case 'EQUIP':
        if (card.suit !== 'diamonds') return { error: 'NOT_WEAPON' }
        s.weapon = card.value
        s.limit = null
        emit('WEAPON_EQUIPPED', { card })
        break
      case 'DRINK':
        if (card.suit !== 'hearts') return { error: 'NOT_POTION' }
        if (s.drank) return { error: 'ALREADY_DRANK' }
        s.hp = Math.min(20, s.hp + card.value)
        s.drank = true
        emit('POTION_CONSUMED', { card, hp: s.hp, healed: s.hp - state.hp })
        break
      case 'STORE':
        if (card.suit !== 'hearts') return { error: 'NOT_POTION' }
        s.bag = [...s.bag, card]
        emit('POTION_STORED', { card })
    }
  }

  s.turn++
  const lost = s.hp === 0
  const won = !lost && !s.room.length && !s.deck.length
  Object.assign(s, advanceRun(s, reward, lost || won))
  if (lost || won) {
    emit(lost ? 'GAME_LOST' : 'GAME_WON', { hp: s.hp, gold: s.gold, actions: s.actions })
    return { state: s, events, status: lost ? 'LOST' : 'WON' }
  }
  if (move.type === 'FLEE' || s.turn === 3) {
    if (move.type !== 'FLEE') {
      emit('ROOM_COMPLETED', { carried: s.room })
      const count = 4 - s.room.length
      s.room = [...s.room, ...s.deck.slice(0, count)]
      s.deck = s.deck.slice(count)
    }
    s.turn = 0
    s.round++
    s.drank = false
    emit('ROOM_DEALT', { cards: s.room })
  }
  if (s.shopping) {
    s.offers = shop().map(item => ({
      ...item, id: `joker-${s.actions}-${item.suit}-${item.index}`, monster: false,
    }))
    emit('SHOP_OPENED', { offers: s.offers })
  }
  return active
}

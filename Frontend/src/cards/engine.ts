import { fight, flee } from './combat.ts'
import { advanceRun, stockShop, type StockItem } from './economy.ts'

export const suits = ['hearts', 'diamonds', 'clubs', 'spades'] as const

export type Card = { id: string, suit: typeof suits[number], value: number, monster: boolean }
export type Offer = Card & StockItem
export type GameState = {
  room: Card[], deck: Card[], bag: Card[], round: number, turn: number,
  hp: number, weapon: number, limit: number | null, drank: boolean, escapes: number,
  gold: number, actions: number, shopping: boolean, offers?: Offer[],
}

export type Board = Omit<GameState, 'deck' | 'offers'> & { remainingCards: number, offers: Offer[] }

export type Move =
  | { type: 'STRIKE' | 'PUNCH' | 'DRINK' | 'STORE' | 'EQUIP' | 'REAP', cardId: string }
  | { type: 'PURCHASE', cardId: string, mode: 'STORE' | 'USE' }
  | { type: 'FLEE' | 'CLOSE_SHOP' | 'ABANDON' }

type Payload = Record<string, string | number | boolean | null | Card | Card[]>
type Event = { type: string, roomNumber: number, payload: Payload }
type Outcome = { state: GameState, events: Event[], status: 'ACTIVE' | 'LOST' | 'WON' | 'ABANDONED' }

export function resolve(state: GameState, move: Move, shop = stockShop): Outcome | { error: string } {
  const s = { ...state, offers: state.offers ?? [] }
  const events: Event[] = []
  function emit(type: string, payload: Payload = {}) {
    events.push({ type, roomNumber: s.round, payload })
  }
  const active = { state: s, events, status: 'ACTIVE' as const }
  if (move.type === 'ABANDON') {
    emit('GAME_ABANDONED')
    return { state: s, events, status: 'ABANDONED' }
  }
  if (s.shopping !== (move.type === 'PURCHASE' || move.type === 'REAP' || move.type === 'CLOSE_SHOP')) {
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
  if (move.type === 'REAP') {
    const offer = s.offers.find(item => item.effect === 'REAP')
    if (!offer) return { error: 'INVALID_OFFER' }
    const card = s.room.find(item => item.id === move.cardId)
    if (!card) return { error: 'INVALID_CARD' }
    s.room = s.room.filter(item => item !== card)
    emit('CARD_REAPED', { offer, card })
    closeShop()
  } else if (move.type === 'FLEE') {
    const next = flee(s)
    if (!next) return { error: 'CANNOT_FLEE' }
    emit('ROOM_ESCAPED', { escapes: next.escapes, returned: s.room })
    Object.assign(s, next)
  } else if ('cardId' in move) {
    let card: Card
    let use: 'STRIKE' | 'PUNCH' | 'EQUIP' | 'DRINK' | 'STORE'
    if (move.type === 'PURCHASE') {
      const offer = s.offers.find(item => item.id === move.cardId)
      if (!offer || offer.effect === 'REAP') return { error: 'INVALID_OFFER' }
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

  if (move.type !== 'REAP') s.turn++
  const lost = s.hp === 0
  const won = !lost && !s.room.length && !s.deck.length
  if (move.type !== 'REAP') Object.assign(s, advanceRun(s, reward, lost || won))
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


// Ordinary room and inventory choices, excluding escapes and shop purchases.
export function* roomMoves(state: GameState): Generator<Move> {
  for (const card of [...state.room, ...state.bag]) {
    const moves: ('STRIKE' | 'PUNCH' | 'EQUIP' | 'STORE' | 'DRINK')[] = card.monster ? ['STRIKE', 'PUNCH']
      : card.suit === 'diamonds' ? ['EQUIP']
      : state.room.includes(card) ? ['STORE', 'DRINK'] : ['DRINK']
    for (const type of moves) yield { type, cardId: card.id }
  }
}

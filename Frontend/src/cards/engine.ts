import { fight, flee } from './combat.ts'
import { applyJoker } from './applyJoker.ts'
import { advanceRun, type Effect, stockShop, type StockItem } from './economy.ts'

export const suits = ['hearts', 'diamonds', 'clubs', 'spades'] as const

export type PlayingDeck = 'original' | 'green'
export type Card = {
  poison?: 1 | 2 | 3
  potionType?: 'health' | 'antidote'
  id: string, suit: typeof suits[number], value: number, monster: boolean, effect?: StockItem['effect'] }
export type Offer = Card & StockItem
export type PoisonState = {
  poison?: 0 | 1 | 2 | 3
  drankAntidote?: boolean
  poisonDeath?: boolean
}

export type GameState = PoisonState & {
  room: Card[], deck: Card[], bag: Card[], round: number, turn: number, extraAction?: boolean, reveal?: Card[],
  hp: number, weapon: number, limit: number | null, drank: boolean, escapes: number,
  gold: number, actions: number, shopping: boolean, offers?: Offer[],
}

export type Board = Omit<GameState, 'deck' | 'offers'> & { remainingCards: number, offers: Offer[] }

export function actionLimit(state: Pick<GameState, 'extraAction'>) {
  return state.extraAction ? 4 : 3
}

export type JokerMove = { type: 'JOKER', effect: Effect, targets: string[] }
export type Move =
  | JokerMove
  | { type: 'REAP', cardId: string }
  | { type: 'STRIKE' | 'PUNCH' | 'DRINK' | 'STORE' | 'EQUIP', cardId: string }
  | { type: 'PURCHASE', cardId: string, mode: 'STORE' | 'USE' }
  | { type: 'FLEE' | 'CLOSE_SHOP' | 'ABANDON' }

export type Payload = Record<string, string | number | boolean | null | Card | Card[]>
type Event = { type: string, roomNumber: number, payload: Payload }
type Outcome = { state: GameState, events: Event[], status: 'ACTIVE' | 'LOST' | 'WON' | 'ABANDONED' }

// A cure takes effect before the end of this action. New venom starts next action.
export function afterPoison(hp: number, poison = 0) {
  return Math.max(0, hp - poison)
}

export function resolve(state: GameState, move: Move, shop = stockShop, random = Math.random): Outcome | { error: string } {
  const s = { ...state, offers: state.offers ?? [] }
  delete s.reveal
  const events: Event[] = []
  function emit(type: string, payload: Payload = {}) {
    events.push({ type, roomNumber: s.round, payload })
  }
  const active = { state: s, events, status: 'ACTIVE' as const }
  if (move.type === 'ABANDON') {
    emit('GAME_ABANDONED')
    return { state: s, events, status: 'ABANDONED' }
  }
  const special = move.type === 'REAP' || move.type === 'JOKER'
  if (!special && s.shopping !== (move.type === 'PURCHASE' || move.type === 'CLOSE_SHOP')) {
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
  let exposure: Card['poison']
  if (special) {
    const effect = move.type === 'REAP' ? 'REAP' : move.effect
    const targets = move.type === 'REAP' ? [move.cardId] : move.targets
    const sale = s.shopping ? s.offers.find(item => item.effect === effect) : undefined
    const offer = s.shopping ? sale : s.bag.find(item => item.effect === effect)
    if (!offer) return { error: s.shopping ? 'INVALID_OFFER' : 'SHOP_CLOSED' }
    const price = sale?.price ?? 0
    if (s.gold < price) return { error: 'INSUFFICIENT_GOLD' }
    const error = applyJoker(s, effect, targets, offer, emit, random)
    if (error) return { error }
    if (price) {
      s.gold -= price
      emit('ITEM_PURCHASED', { offer, mode: 'USE', gold: s.gold })
    }
    if (s.shopping) closeShop()
    else s.bag = s.bag.toSpliced(s.bag.indexOf(offer), 1)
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
      if (!offer || (offer.effect && move.mode !== 'STORE')) return { error: 'INVALID_OFFER' }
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
        if (s.hp < state.hp) exposure = card.poison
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
        if (card.potionType === 'antidote') {
          if (s.drankAntidote) return { error: 'ALREADY_CURED' }
          if (!s.poison) return { error: 'NOT_POISONED' }
          emit('POISON_CURED', { card, poison: s.poison, hp: s.hp })
          s.poison = 0
          s.drankAntidote = true
          break
        }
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

  if (!special) {
    s.turn++
    if (s.poison && s.hp > 0) {
      const before = s.hp
      s.hp = afterPoison(before, s.poison)
      emit('POISON_DAMAGE', { damage: before - s.hp, hp: s.hp })
      if (!s.hp) s.poisonDeath = true
    }
    if (s.hp && exposure && exposure > (s.poison ?? 0)) {
      s.poison = exposure
      emit('POISON_APPLIED', { poison: exposure })
    }
  }
  const lost = s.hp === 0
  const won = !lost && !s.room.length && !s.deck.length
  if (!special) Object.assign(s, advanceRun(s, reward, lost || won))
  if (lost || won) {
    emit(lost ? 'GAME_LOST' : 'GAME_WON', { hp: s.hp, gold: s.gold, actions: s.actions })
    return { state: s, events, status: lost ? 'LOST' : 'WON' }
  }
  if (move.type === 'FLEE' || s.turn >= actionLimit(s) || !s.room.length) {
    if (move.type !== 'FLEE') {
      emit('ROOM_COMPLETED', { carried: s.room })
      const count = 4 - s.room.length
      s.room = [...s.room, ...s.deck.slice(0, count)]
      s.deck = s.deck.slice(count)
    }
    delete s.extraAction
    s.turn = 0
    s.round++
    s.drank = false
    if (s.drankAntidote) s.drankAntidote = false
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
  if (state.bag.some(card => card.effect === 'REAP')) {
    for (const card of state.room) yield { type: 'REAP', cardId: card.id }
  }
  for (const card of [...state.room, ...state.bag]) {
    if (card.effect) continue
    const moves: ('STRIKE' | 'PUNCH' | 'EQUIP' | 'STORE' | 'DRINK')[] = card.monster ? ['STRIKE', 'PUNCH']
      : card.suit === 'diamonds' ? ['EQUIP']
      : state.room.includes(card) ? ['STORE', 'DRINK'] : ['DRINK']
    for (const type of moves) yield { type, cardId: card.id }
  }
}

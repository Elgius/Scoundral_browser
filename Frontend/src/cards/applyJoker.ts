import { abilities, type Effect } from './economy.ts'
import type { Card, GameState, Payload } from './engine.ts'

// Only mutate the resolver's working copy. Room and deck arrays may be shared with reset snapshots.
export function applyJoker(s: GameState, effect: Effect, targets: string[], offer: Card,
  emit: (type: string, payload: Payload) => void, random: () => number) {
  if (targets.length !== abilities[effect][2]) return 'INVALID_TARGETS'
  const [card, other] = targets.map(id => s.room.find(c => c.id === id))
  if (targets.length && !card) return 'INVALID_CARD'
  switch (effect) {
    case 'REAP':
      s.room = s.room.filter(c => c !== card)
      emit('CARD_REAPED', { offer, card: card! })
      break
    case 'TIME_THIEF':
      if (s.extraAction) return 'ALREADY_EXTENDED'
      s.extraAction = true
      emit('ACTION_GRANTED', { offer })
      break
    case 'BLACKSMITH':
      if (!s.weapon || s.limit === null) return 'NO_WORN_WEAPON'
      s.limit = null
      emit('WEAPON_REPAIRED', { offer, weapon: s.weapon })
      break
    case 'ORACLE':
      if (!s.deck.length) return 'EMPTY_DECK'
      s.reveal = s.deck.slice(0, 4)
      emit('DECK_REVEALED', { offer, cards: s.reveal })
      break
    case 'TRICKSTER': {
      if (!s.deck.length) return 'EMPTY_DECK'
      const index = Math.floor(random() * s.deck.length)
      const replacement = s.deck[index]
      s.deck = s.deck.with(index, card!)
      s.room = s.room.with(s.room.indexOf(card!), replacement)
      emit('CARD_SWAPPED', { offer, card: card!, replacement })
      break
    }
    case 'IMPOSTOR': {
      if (!card?.monster) return 'NOT_MONSTER'
      const replacement: Card = {
        id: 'impostor-' + card.id, monster: false,
        suit: random() < .5 ? 'diamonds' : 'hearts', value: 2 + Math.floor(random() * 9),
      }
      s.room = s.room.with(s.room.indexOf(card), replacement)
      emit('MONSTER_TRANSFORMED', { offer, card, replacement })
      break
    }
    case 'MIRROR_MAGE': {
      if (!card?.monster || !other?.monster || card === other) return 'INVALID_PAIR'
      const [strong, weak] = card.value >= other.value ? [card, other] : [other, card]
      const value = strong.value - weak.value
      s.room = s.room.filter(c => c !== weak && (value || c !== strong))
        .map(c => c === strong ? { ...strong, value } : c)
      emit('MONSTERS_DUELLED', { offer, strong, weak, value })
      break
    }
  }
}

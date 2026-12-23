import { lessons } from '../../Frontend/src/cards/tutorial.ts'
import { stockShop } from '../../Frontend/src/cards/economy.ts'
import { resolve } from './actions.ts'
import type { GameState } from './game'
import type { TutorialProgress } from './generated/prisma/client'

export const lessonVersion = 1

export function practice(): GameState {
  const deck = [
    'diamonds-4', 'clubs-7', 'hearts-3', 'spades-8',
    'hearts-5', 'clubs-2', 'diamonds-3',
    'clubs-6', 'spades-14',
    'clubs-13', 'spades-12', 'clubs-11',
    'spades-3', 'diamonds-6', 'hearts-4', 'clubs-5',
  ].map(id => {
    const [suit, rank] = id.split('-')
    return { id, suit: suit as GameState['room'][number]['suit'], value: Number(rank),
      monster: suit === 'clubs' || suit === 'spades' }
  })
  return { room: deck.splice(0, 4), deck, bag: [], hp: 20, weapon: 0, limit: null,
    drank: false, escapes: 3, gold: 0, round: 1, turn: 0, actions: 0, shopping: false, offers: [] }
}

export function finished(state: GameState) {
  return state.actions >= lessons.length + 3
}

export function teach(state: GameState, move: Parameters<typeof resolve>[1]) {
  const target = lessons[state.actions]
  if (finished(state) || move.type === 'ABANDON' ||
      (target ? move.type !== target.type || ('cardId' in target &&
        (!('cardId' in move) || move.cardId !== target.cardId)) : move.type === 'FLEE')) {
    return { error: 'FOLLOW_LESSON' }
  }
  // Offer the same affordable weapons and potions each time.
  return resolve(state, move, () => stockShop(() => 0))
}

export function publicTutorial(row: TutorialProgress) {
  const { deck, ...state } = row.currentState as GameState
  return { tutorial: true, roomId: 'tutorial', path: '/tutorial', version: row.version,
    score: null, summary: null, status: finished(row.currentState as GameState) ? 'WON' : 'ACTIVE',
    state: { ...state, remainingCards: deck.length } }
}

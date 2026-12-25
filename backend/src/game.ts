import type { Game } from './generated/prisma/client'

import { shopProgress, stockShop } from '../../Frontend/src/cards/economy.ts'
import { suits, type GameState } from '../../Frontend/src/cards/engine.ts'
export type { Card, Offer, GameState } from '../../Frontend/src/cards/engine'

import type { Review } from '../../Frontend/src/cards/review'
import type { Move } from '../../Frontend/src/cards/engine'

export type RunState = GameState & {
  nextStock?: ReturnType<typeof stockShop>
  roomStart?: Review['start']
  roomStock?: Review['stock']
  review?: Review
}

// Whitelist visible fields so a saved room never contains the draw pile
// or another nested snapshot from the previous round.
function visible({ hp, weapon, limit, room, bag, drank, round, turn, escapes, actions, gold,
  shopping, offers = [], deck }: GameState) {
  return { hp, weapon, limit, room, bag, drank, round, turn, escapes, actions, gold,
    shopping, offers, remainingCards: deck.length }
}

export function rememberRoom(previous: RunState, next: RunState, move: Move): RunState {
  const dealt = next.round !== previous.round
  const roomStart = dealt ? visible(next) : previous.roomStart ?? visible(previous)
  // Older checkpoints may have no preselected stock. Keep what the shop
  // actually offered, even if purchases later remove some of those items.
  const openedHere = !dealt && !previous.shopping && next.shopping
  const roomStock = openedHere ? next.offers?.map(({ id, monster, ...item }) => item)
    : dealt ? next.nextStock : previous.roomStock ?? previous.nextStock ?? next.nextStock
  if (next.hp === 0 && (move.type === 'STRIKE' || move.type === 'PUNCH')) {
    return { ...next, roomStart: undefined, roomStock: undefined, review: {
      start: roomStart, stock: roomStock ?? [], before: visible(previous),
      attack: move.type, cardId: move.cardId,
    } }
  }
  return { ...next, roomStart, roomStock }
}

export function opening() {
  const initialDeck = suits.flatMap(suit => {
    const monster = suit === 'clubs' || suit === 'spades'
    return Array.from({ length: monster ? 13 : 9 }, (_, i) => ({
      id: `${suit}-${i + 2}`, suit, value: i + 2, monster,
    }))
  })

  // Fisher-Yates with rejection sampling to keep every index equally likely.
  const random = new Uint32Array(1)
  for (let n = initialDeck.length; n > 1; n--) {
    do {
      crypto.getRandomValues(random)
    } while (random[0] >= Math.floor(2 ** 32 / n) * n)
    const i = random[0] % n
    ;[initialDeck[n - 1], initialDeck[i]] = [initialDeck[i], initialDeck[n - 1]]
  }

  const currentState: RunState = {
    nextStock: stockShop(),
    room: initialDeck.slice(0, 4), deck: initialDeck.slice(4), round: 1, turn: 0,
    hp: 20, weapon: 0, limit: null, bag: [], drank: false, escapes: 3,
    gold: 0, actions: 0, shopping: false, offers: [],
  }
  const actionId = crypto.randomUUID()
  return {
    playingDeck: 'original', rulesVersion: '1.0.0', initialDeck, currentState,
    events: { create: [
      { sequence: 1, actionId, type: 'GAME_STARTED', payload: { hp: currentState.hp } },
      { sequence: 2, actionId, type: 'ROOM_DEALT', roomNumber: 1, payload: { cards: currentState.room } },
    ] },
  }
}

export function publicGame(game: Game) {
  const { roomId, playingDeck, rulesVersion, version, startedAt, expiresAt, score } = game
  const expired = game.status === 'ACTIVE' && expiresAt.getTime() <= Date.now()
  const { deck, room, shopping, offers, turn, escapes, actions, nextStock, review } =
    game.currentState as RunState
  // A free removal can leave one extra space at the next deal, including
  // when resuming after the Reaper has already left the shop.
  const extra = (shopping && offers?.some(item => item.effect === 'REAP')) || room.length + turn < 4 ? 1 : 0
  const { remaining } = shopProgress(actions)
  const flights = Math.min(escapes, remaining)
  const count = flights * 4 + Math.floor((turn + remaining - flights) / 3) * 3 + extra
  const upcoming = game.status === 'ACTIVE' && !expired ? deck.slice(0, count) : []
  return {
    upcoming, nextStock, roomId, path: `/play/room:${roomId}`, playingDeck, rulesVersion, version, startedAt, expiresAt,
    status: expired ? 'EXPIRED' : game.status, endedAt: expired ? expiresAt : game.endedAt, score, summary: game.summary,
    state: visible(game.currentState as RunState),
    ...(game.status === 'LOST' && review ? { review } : {}),
  }
}

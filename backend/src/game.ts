import type { Game } from './generated/prisma/client'

import { shopProgress, stockShop } from '../../Frontend/src/cards/economy.ts'
import { suits, type GameState } from '../../Frontend/src/cards/engine.ts'
export type { Card, Offer, GameState } from '../../Frontend/src/cards/engine'

export type RunState = GameState & { nextStock?: ReturnType<typeof stockShop> }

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
  const { room, deck, round, turn, hp, weapon, limit, bag, drank, escapes, gold, actions, shopping, offers = [], nextStock } =
    game.currentState as RunState
  // A flee draws four and resets the turn. Every other completed room
  // draws at most three. Reserve only enough cards to reach the next shop.
  const { remaining } = shopProgress(actions)
  const flights = Math.min(escapes, remaining)
  const count = flights * 4 + Math.floor((turn + remaining - flights) / 3) * 3
  const upcoming = game.status === 'ACTIVE' && !expired ? deck.slice(0, count) : []
  return {
    upcoming, nextStock, roomId, path: `/play/room:${roomId}`, playingDeck, rulesVersion, version, startedAt, expiresAt,
    status: expired ? 'EXPIRED' : game.status, endedAt: expired ? expiresAt : game.endedAt, score, summary: game.summary,
    state: { room, remainingCards: deck.length, round, turn, hp, weapon, limit, bag, drank,
      escapes, gold, actions, shopping, offers },
  }
}

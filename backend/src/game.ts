import type { Game } from './generated/prisma/client'

import { shopProgress, stockShop } from '../../Frontend/src/cards/economy.ts'
import { buildDeck } from '../../Frontend/src/cards/deck.ts'
import type { PlayingDeck, GameState } from '../../Frontend/src/cards/engine.ts'
export type { Card, Offer, GameState } from '../../Frontend/src/cards/engine'

import type { Review, ReplayJokers } from '../../Frontend/src/cards/review'
import type { Move } from '../../Frontend/src/cards/engine'

export type RunState = GameState & {
  nextStock?: ReturnType<typeof stockShop>
  roomJokers?: ReplayJokers & { indices: number[] }
  roomStart?: Review['start']
  roomStock?: Review['stock']
  review?: Review
}

// Whitelist visible fields so a saved room never contains the draw pile
// or another nested snapshot from the previous round.
function visible({ poison, drankAntidote, poisonDeath, extraAction, reveal, hp, weapon, limit, room, bag, drank, round, turn, escapes, actions, gold,
  shopping, offers = [], deck }: GameState) {
  return { ...(poison !== undefined && { poison, drankAntidote: !!drankAntidote }),
    ...(poisonDeath && { poisonDeath }), ...(extraAction && { extraAction }), ...(reveal && { reveal }), hp, weapon, limit, room, bag, drank, round, turn, escapes, actions, gold,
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
  let roomJokers = dealt ? undefined : previous.roomJokers
  if (move.type === 'JOKER' && (move.effect === 'TRICKSTER' || move.effect === 'IMPOSTOR')) {
    roomJokers = roomJokers ? structuredClone(roomJokers) : { pool: previous.deck.slice(0, 4), indices: [], swaps: [], items: [] }
    const replacement = next.room[previous.room.findIndex(c => c.id === move.targets[0])]
    if (move.effect === 'IMPOSTOR') roomJokers.items.push(replacement)
    else {
      // Map the actual swap to its slot in the compact replay pool, including
      // repeated swaps into a slot that has already changed.
      const index = next.deck.findIndex(c => c.id === move.targets[0])
      if (index >= 4 && !roomJokers.indices.includes(index)) {
        roomJokers.indices.push(index)
        roomJokers.pool.push(replacement)
      }
      roomJokers.swaps.push(index < 4 ? index : 4 + roomJokers.indices.indexOf(index))
    }
  }
  if (next.hp === 0 && (next.poisonDeath || move.type === 'STRIKE' || move.type === 'PUNCH')) {
    const available = [...roomStart.bag, ...roomStart.offers, ...(roomStock ?? [])]
    if (!roomJokers && available.some(c => c.effect === 'ORACLE' || c.effect === 'TRICKSTER')) {
      roomJokers = { pool: previous.deck.slice(0, 4), indices: [], swaps: [], items: [] }
    }
    const practiceJokers = roomJokers && { pool: roomJokers.pool, swaps: roomJokers.swaps, items: roomJokers.items }
    return { ...next, roomJokers: undefined, roomStart: undefined, roomStock: undefined, review: {
      start: practiceJokers ? { ...roomStart, practiceJokers } : roomStart,
      stock: roomStock ?? [], before: visible(previous),
      attack: next.poisonDeath ? 'POISON' : move.type === 'STRIKE' ? 'STRIKE' : 'PUNCH',
      cardId: 'cardId' in move ? move.cardId : '',
    } }
  }
  return { ...next, roomJokers, roomStart, roomStock }
}

export function opening(playingDeck: PlayingDeck = 'original') {
  const initialDeck = buildDeck(playingDeck)
  const currentState: RunState = {
    ...(playingDeck === 'green' && { poison: 0, drankAntidote: false }),
    nextStock: stockShop(),
    room: initialDeck.slice(0, 4), deck: initialDeck.slice(4), round: 1, turn: 0,
    hp: 20, weapon: 0, limit: null, bag: [], drank: false, escapes: 3,
    gold: 0, actions: 0, shopping: false, offers: [],
  }
  const actionId = crypto.randomUUID()
  return {
    playingDeck, rulesVersion: '1.0.0', initialDeck, currentState,
    events: { create: [
      { sequence: 1, actionId, type: 'GAME_STARTED', payload: { hp: currentState.hp } },
      { sequence: 2, actionId, type: 'ROOM_DEALT', roomNumber: 1, payload: { cards: currentState.room } },
    ] },
  }
}

export function publicGame(game: Game) {
  const { roomId, playingDeck, rulesVersion, version, startedAt, expiresAt, score } = game
  const expired = game.status === 'ACTIVE' && expiresAt.getTime() <= Date.now()
  const { deck, room, bag, shopping, offers, turn, escapes, actions, nextStock, review, extraAction } =
    game.currentState as RunState
  // Cover free removals already made this room and every available Reaper.
  const extra = Math.max(0, 4 - room.length - turn) + bag.filter(item => item.effect === 'REAP').length
    + (shopping && offers?.some(item => item.effect === 'REAP') ? 1 : 0)
  const { remaining } = shopProgress(actions)
  const flights = Math.min(escapes, remaining)
  const bonus = extraAction ? 1 : 0
  const count = bonus + flights * 4 + Math.floor((turn + remaining - flights) / 3) * 3 + extra
  const upcoming = game.status === 'ACTIVE' && !expired ? deck.slice(0, count) : []
  return {
    upcoming, nextStock, roomId, path: `/play/room:${roomId}`, playingDeck, rulesVersion, version, startedAt, expiresAt,
    status: expired ? 'EXPIRED' : game.status, endedAt: expired ? expiresAt : game.endedAt, score, summary: game.summary,
    state: visible(game.currentState as RunState),
    ...(game.status === 'LOST' && review ? { review } : {}),
  }
}

import { resumeTutorial } from './tutorialSave.ts'
import type { stockShop } from './cards/economy.ts'
import { actionLimit, resolve, type PoisonState, type PlayingDeck, type Move, type Offer } from './cards/engine.ts'
import { GameError, recover } from './recovery.ts'
export { GameError, type Move, type Offer }

export type Face = {
  poison?: 1 | 2 | 3
  potionType?: 'health' | 'antidote'
  id: string
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades'
  monster: boolean
  value: number
}
export type RunSummary = {
  scoringVersion: number
  points: { monsters: number, victory: number, health: number, escapes: number }
  killedBy: string | null
  monstersDefeated: number
  roomsCleared: number
  damageTaken: number
  healthRestored: number
  goldEarned: number
  goldSpent: number
  escapesUsed: number
}
export type Game = {
  playingDeck?: PlayingDeck
  review?: import('./cards/review').Review
  upcoming?: Face[]
  nextStock?: ReturnType<typeof stockShop>
  tutorial?: boolean
  tutorialDeck?: Face[]
  score: number | null
  summary: RunSummary | null
  roomId: string
  path: string
  status: 'ACTIVE' | 'WON' | 'LOST' | 'ABANDONED' | 'EXPIRED'
  version: number
  state: PoisonState & {
    extraAction?: boolean, reveal?: Face[], hp: number, weapon: number, limit: number | null, round: number, turn: number,
    room: Face[], bag: (Face | Offer)[], drank: boolean, escapes: number, remainingCards: number,
    actions: number, shopping: boolean, gold: number, offers: Offer[],
  }
}
// Get the guest cookie before creating the first run. If the creation
// response is lost, subsequent attempts will find the same player's game.
let guestKnown = false
async function ensureGuest() {
  if (!guestKnown) {
    await recover('/api/session', {})
    guestKnown = true
  }
}

async function request(path: string, body?: object, signal?: AbortSignal): Promise<Game> {
  const data = await recover('/api/games' + path, body, signal)
  if (data.game) guestKnown = true
  return data.game
}

// Keep drafts and in-flight retries in memory. Reloading reads the server
// checkpoint without posting anything from the previous play session.
export function runSession(initial: Game, onConflict: (error: unknown) => void = () => {}) {
  let confirmed = initial
  let current = initial
  let moves: Move[] = []
  let saving: Promise<Game> | undefined

  function flush(): Promise<Game> {
    if (saving) return moves.length ? saving.then(flush) : saving
    if (!moves.length) return Promise.resolve(confirmed)
    const batch = { version: confirmed.version, actionId: crypto.randomUUID(), moves }
    moves = []
    saving = request('/' + encodeURIComponent(confirmed.roomId) + '/actions', batch).then(game => {
      if (game.version !== batch.version + 1) throw new GameError('STALE_VERSION', game)
      confirmed = game
      // The player may have bought items or played visible cards while the
      // shop saved. No further deal can occur before the new preview arrives.
      current = moves.length ? { ...current, version: game.version,
        upcoming: game.upcoming, nextStock: game.nextStock } : game
      return game
    }).catch(error => {
      moves = []
      if (error instanceof GameError && error.game) confirmed = error.game
      current = confirmed
      throw error
    }).finally(() => { saving = undefined })
    return saving
  }

  function play(move: Move): Game | Promise<Game | undefined> | undefined {
    if (current.status !== 'ACTIVE') return
    const { remainingCards, ...visible } = current.state
    // Resolve specials against the authoritative deck. A checkpoint includes
    // pending purchases and returns the new preview before another action.
    if (move.type === 'JOKER') {
      if (saving) return saving.then(() => play(move))
      moves.push(move)
      return flush()
    }
    const spendsTurn = move.type !== 'CLOSE_SHOP' && move.type !== 'REAP' && !(move.type === 'PURCHASE' && move.mode === 'STORE')
    if (saving && (move.type === 'FLEE' || visible.room.length === 1 || (spendsTurn && visible.turn >= actionLimit(visible) - 1))) {
      return saving.then(() => play(move))
    }
    // During a rolling deploy an older server may omit the preview.
    if (!current.upcoming) {
      moves.push(move)
      return flush()
    }
    const preview = current.upcoming
    const result = resolve({ ...visible, deck: preview }, move, () => current.nextStock ?? [])
    if ('error' in result) return
    moves.push(move)
    const { deck, ...state } = result.state
    const opened = !visible.shopping && state.shopping
    const needsStock = opened && !current.nextStock
    current = { ...current, upcoming: deck, status: result.status,
      state: { ...state, offers: state.offers ?? [],
        remainingCards: remainingCards + deck.length - preview.length } }
    // Older runs have no preselected stock until their first checkpoint.
    if (result.status !== 'ACTIVE' || needsStock) return flush()
    if (opened) void flush().catch(onConflict)
    return current
  }

  return { play, flush, confirmed: () => confirmed, dirty: () => !!saving || moves.length > 0 }
}

export async function loadGame(id: string, signal: AbortSignal) {
  const game = await request('/' + encodeURIComponent(id), undefined, signal)
  signal.throwIfAborted()
  return game.tutorial ? resumeTutorial(game, signal) : game
}

export async function activeGame(): Promise<Game | null> {
  return request('/active')
}

export async function startGame(replaceRoomId?: string, playingDeck?: PlayingDeck) {
  try {
    if (!replaceRoomId) await ensureGuest()
    return await request('', { replaceRoomId, playingDeck })
  } catch (error) {
    // A replacement can commit even if its first response was lost.
    if (error instanceof GameError && error.message === 'ACTIVE_GAME_CHANGED') {
      const current = await activeGame()
      if (current) return current
    }
    throw error
  }
}

export async function startTutorial() {
  await ensureGuest()
  return resumeTutorial(await request('/tutorial', {}))
}

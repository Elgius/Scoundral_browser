import { resumeTutorial } from './tutorialSave.ts'
import { resolve, type Move } from './cards/engine.ts'
import { GameError, read, recover, write } from './recovery.ts'
export { GameError, type Move }

export type Face = {
  id: string
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades'
  monster: boolean
  value: number
}
export type Offer = Face & { name: string, index: number, price: number }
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
  tutorial?: boolean
  tutorialDeck?: Face[]
  score: number | null
  summary: RunSummary | null
  roomId: string
  path: string
  status: 'ACTIVE' | 'WON' | 'LOST' | 'ABANDONED' | 'EXPIRED'
  version: number
  state: {
    hp: number, weapon: number, limit: number | null, round: number, turn: number,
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

type Checkpoint = { actionId: string, version: number, moves: Move[] }
type Command = Checkpoint | (Move & { actionId: string, version: number })
const pendingKey = (id: string) => 'scoudral:pending:' + id

async function dispatch(id: string, command: Command, signal?: AbortSignal) {
  const key = pendingKey(id)
  const serialized = JSON.stringify(command)
  write(key, serialized)
  try {
    const game = await request('/' + encodeURIComponent(id) + '/actions', command, signal)
    if (read(key) === serialized) write(key)
    return game
  } catch (error) {
    // A cancelled page load is not proof that a pending move failed.
    if (error instanceof GameError && read(key) === serialized) write(key)
    throw error
  }
}

export function submit(game: Game, move: Move) {
  return dispatch(game.roomId, { ...move, actionId: crypto.randomUUID(), version: game.version })
}

// Only predict moves that depend entirely on the visible cards. The server
// supplies draws, shop stock and final scores, and validates each checkpoint.
export function runSession(initial: Game) {
  let confirmed = initial
  let draft: Checkpoint | undefined
  let saving: Promise<Game> | undefined

  function reset(game: Game) {
    draft = undefined
    confirmed = game
    return game
  }

  function flush() {
    if (!draft) return Promise.resolve(confirmed)
    return saving ??= dispatch(confirmed.roomId, draft).then(reset, error => {
      if (error instanceof GameError) reset(error.game ?? confirmed)
      throw error
    }).finally(() => { saving = undefined })
  }

  function play(game: Game, move: Move) {
    if (saving || game.status !== 'ACTIVE') return
    const { remainingCards, ...visible } = game.state
    // A flee always needs a real deck. Never display a simulated deal.
    const result = move.type === 'FLEE' ? null : resolve({ ...visible, deck: [] }, move, () => [])
    if (result && 'error' in result) return
    draft ??= { actionId: crypto.randomUUID(), version: confirmed.version, moves: [] }
    draft.moves.push(move)
    if (!result || result.status !== 'ACTIVE' || result.state.round !== visible.round ||
        (!visible.shopping && result.state.shopping) || draft.moves.length >= 8) return flush()

    const key = pendingKey(game.roomId)
    const serialized = JSON.stringify(draft)
    write(key, serialized)
    // If storage is unavailable, confirm now instead of risking a lost draft.
    if (read(key) !== serialized) return flush()
    const { deck, ...state } = result.state
    // A local projection cannot contain any newly dealt cards.
    if (deck.length) return flush()
    return { ...game, state: { ...state, offers: state.offers ?? [], remainingCards } }
  }

  return { play, flush, reset, confirmed: () => confirmed, dirty: () => !!draft }
}

async function reconcile(game: Game, signal?: AbortSignal) {
  if (game.tutorial) game = await resumeTutorial(game, signal)
  const key = pendingKey(game.roomId)
  const raw = read(key)
  if (!raw) return game
  let command: Command | undefined
  try { command = JSON.parse(raw) } catch { /* Ignore an incomplete record. */ }
  // A higher version means this action committed or another tab moved first.
  if (!command?.actionId || command.version !== game.version || game.status !== 'ACTIVE') {
    write(key)
    return game
  }
  try {
    return await dispatch(game.roomId, command, signal)
  } catch (error) {
    if (error instanceof GameError && error.game) return error.game
    throw error
  }
}

export async function loadGame(id: string, signal: AbortSignal) {
  try {
    const game = await request('/' + encodeURIComponent(id), undefined, signal)
    signal.throwIfAborted()
    return await reconcile(game, signal)
  } catch (error) {
    if (error instanceof GameError && error.message === 'GAME_NOT_FOUND') write(pendingKey(id))
    throw error
  }
}

export async function activeGame(): Promise<Game | null> {
  const game = await request('/active')
  return game && reconcile(game)
}

export async function startGame(replaceRoomId?: string) {
  try {
    if (!replaceRoomId) await ensureGuest()
    return await reconcile(await request('', { replaceRoomId }))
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
  return reconcile(await request('/tutorial', {}))
}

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
export type Move =
  | { type: 'FLEE' | 'CLOSE_SHOP' | 'ABANDON' }
  | { type: 'STRIKE' | 'PUNCH' | 'STORE' | 'EQUIP' | 'DRINK', cardId: string }
  | { type: 'PURCHASE', cardId: string, mode: 'STORE' | 'USE' }

export class GameError extends Error {
  game?: Game
  constructor(message: string, game?: Game) {
    super(message)
    this.game = game
  }
}

async function request(path: string, body?: object, signal?: AbortSignal) {
  const response = await fetch('/api/games' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(20000),
  })
  if (response.status >= 500) throw new Error('Server unavailable')
  const data = await response.json()
  if (!response.ok) throw new GameError(data.error, data.game)
  return data.game as Game
}

export const startTutorial = () => request('/tutorial', {})
export const activeGame = (): Promise<Game | null> => request('/active')
export const startGame = (replaceRoomId?: string) => request('', { replaceRoomId })
export const loadGame = (id: string, signal: AbortSignal) => request('/' + encodeURIComponent(id), undefined, signal)

export async function submit(game: Game, move: Move) {
  const body = { ...move, actionId: crypto.randomUUID(), version: game.version }
  const path = '/' + game.roomId + '/actions'
  try {
    return await request(path, body)
  } catch (error) {
    // A lost response might already have committed. Retry the identical decision.
    if (error instanceof GameError) throw error
    return request(path, body)
  }
}

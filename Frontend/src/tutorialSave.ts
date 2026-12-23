import type { Game, Move } from './api'
import { finished, teach } from './cards/tutorial.ts'
import { GameError, read, recover, write } from './recovery.ts'

type Checkpoint = { actionId: string, version: number, moves: Move[] }
const key = 'scoudral:tutorial:checkpoints'
const url = '/api/games/tutorial/actions'

async function save(batch: Checkpoint, signal?: AbortSignal): Promise<Game> {
  return (await recover(url, batch, signal)).game
}

// A reload can interrupt a request after the database committed it. Resend
// the same ID so the server can distinguish a retry from another tab's move.
export async function resumeTutorial(game: Game, signal?: AbortSignal) {
  const raw = read(key)
  if (!raw) return game
  let batches: Checkpoint[]
  try { batches = JSON.parse(raw) } catch { batches = [] }
  if (!Array.isArray(batches) || game.status !== 'ACTIVE') {
    write(key)
    return game
  }
  try {
    for (const [index, batch] of batches.entries()) {
      if (!batch || (batch.version !== game.version && batch.version !== game.version - 1)) break
      game = await save(batch, signal)
      signal?.throwIfAborted()
      // Keep only the unconfirmed suffix if recovery itself is interrupted.
      write(key, JSON.stringify(batches.slice(index + 1)))
    }
  } catch (error) {
    if (!(error instanceof GameError)) throw error
    write(key)
    if (error.game) return error.game
    throw error
  }
  write(key)
  return game
}

export function tutorialSession(initial: Game, onError: (error: unknown) => void) {
  let current = initial
  const queue: Checkpoint[] = []
  let draft: Checkpoint | undefined
  let saving: Promise<boolean> | undefined

  function persist() {
    const pending = draft ? [...queue, draft] : queue
    write(key, pending.length ? JSON.stringify(pending) : undefined)
  }

  async function drain() {
    try {
      while (queue.length) {
        await save(queue[0])
        queue.shift()
        persist()
      }
      return true
    } catch (error) {
      if (error instanceof GameError && error.game) {
        current = error.game
        queue.length = 0
        draft = undefined
        persist()
      }
      onError(error)
      return false
    } finally {
      saving = undefined
    }
  }

  function flush() {
    if (draft) {
      queue.push(draft)
      draft = undefined
    }
    if (!queue.length) return Promise.resolve(true)
    return saving ??= drain()
  }

  function play(move: Move) {
    if (!current.tutorialDeck) throw new Error('Missing tutorial deck')
    const result = teach({ ...current.state, deck: current.tutorialDeck }, move)
    if ('error' in result) return
    const { deck, ...state } = result.state
    const checkpoint = state.round !== current.state.round || finished(result.state)
    draft ??= { actionId: crypto.randomUUID(), version: current.version, moves: [] }
    draft.moves.push(move)
    persist()
    // Reserve the next version locally. A slow acknowledgement must never
    // replace newer actions that the player has already taken.
    current = {
      ...current, tutorialDeck: deck, status: finished(result.state) ? 'WON' : 'ACTIVE',
      version: draft.version + 1,
      state: { ...state, offers: state.offers ?? [], remainingCards: deck.length },
    }
    if (checkpoint) void flush()
    return current
  }

  return { play, flush }
}

import { resolve, roomMoves, type GameState, type Move } from './engine.ts'
import { stockShop } from './economy.ts'

export const challenges = [
  'Defeat the Dire Wolf and finish at 20 HP. Leave the Gargoyle for next room.',
  'Defeat the Gargoyle and drink the Crimson Flask from your bag. Keep the sling and slime for later.',
  'Defeat the slime and rogue with at least 14 HP left. Equip the sling before leaving.',
  'Reach the shop in one action without fighting any of these monsters.',
  'Finish this room on your own. Choose cards or use your bag.',
]

export function finished(state: GameState) {
  return state.actions >= 13
}

// Only save choices that leave a solution. Search at most the remaining
// three actions, never the rest of the deck or a random shop.
function meetsGoal(round: number, next: GameState) {
  const has = (id: string) => next.room.some(card => card.id === id)
  if (round === 1) return next.hp === 20 && has('spades-8') && !has('clubs-7')
  if (round === 2) return next.hp === 17 && !has('spades-8') && !has('hearts-5')
    && !next.bag.length && has('diamonds-3') && has('clubs-2')
  return next.hp >= 14 && !has('clubs-2') && !has('clubs-6') && next.weapon === 3
}

function viable(state: GameState, move: Move): boolean {
  if (state.round === 4) return move.type === 'FLEE'
  if (move.type === 'FLEE' || move.type === 'ABANDON') return false
  const result = resolve(state, move, () => [])
  if ('error' in result || result.status !== 'ACTIVE') return false
  if (result.state.round !== state.round) return meetsGoal(state.round, result.state)
  return !!suggestMove(result.state)
}

export function suggestMove(state: GameState): Move | undefined {
  if (state.round === 4) return { type: 'FLEE' }
  if (state.round > 4) return
  for (const move of roomMoves(state)) if (viable(state, move)) return move
}

export function teach(state: GameState, move: Move) {
  if (finished(state) || move.type === 'ABANDON' ||
      (state.round <= 4 ? !viable(state, move) : move.type === 'FLEE')) {
    return { error: 'FOLLOW_LESSON' }
  }
  return resolve(state, move, () => stockShop(() => 0))
}

export function explainAttempt(state: GameState, move: Move) {
  if (move.type === 'FLEE') return 'Fleeing sends every remaining card to the bottom of the deck. You still need cards in this room.'
  if (state.round === 4) return 'Fighting spends your last action before the shop. An escape also counts as an action and costs no HP.'
  const result = resolve(state, move, () => [])
  if ('error' in result) return 'This move is unavailable.'
  const damage = state.hp - result.state.hp
  if (move.type === 'DRINK' && !damage) return 'You’re at full health. Drinking now wastes the potion and your one drink this room.'
  if (state.round === 2 && move.type === 'DRINK') return 'Drinking straight from the room skips bag practice. Store the flask first, then open the bag.'
  if (state.round === 1 && move.type === 'STORE') return 'Storing costs an action. Save that action to drink after fighting the wolf.'
  if (state.round === 1 && 'cardId' in move && move.cardId === 'spades-8') return 'The Gargoyle needs to carry over. Leave it untouched for all three actions.'
  if (state.round === 2) return 'That spends an action you need for the Gargoyle, storing the flask or drinking from your bag.'
  if (state.round === 3 && 'cardId' in move && move.cardId === 'spades-14') return 'Leave the Grim Reaper for the next room. You need all three actions for the slime, rogue and sling.'
  if (damage > 0) return `That costs ${damage} HP and leaves you at ${result.state.hp}. You won’t have enough health to meet the goal. Try blocking more damage.`
  return 'That strike would lower your rank limit too soon. Try fighting the higher rank first.'
}

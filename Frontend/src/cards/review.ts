import { resolve, type Board, type Move } from './engine.ts'
import type { stockShop } from './economy.ts'
import { attackPreview } from './guide.ts'

export type Review = {
  start: Board
  stock: ReturnType<typeof stockShop>
  before: Board
  attack: 'STRIKE' | 'PUNCH'
  cardId: string
}

// A replay ends at the room boundary. Never draw or request another hand.
export function rehearse(board: Board, move: Move, stock: Review['stock']):
  { status: 'WON' | 'LOST' | 'ACTIVE', state: Board } | undefined {
  if (move.type === 'ABANDON') return
  if (move.type === 'FLEE') {
    if (board.shopping || !board.remainingCards || !board.escapes) return
    return { status: 'WON' as const, state: { ...board, escapes: board.escapes - 1, actions: board.actions + 1 } }
  }
  const result = resolve({ ...board, deck: [] }, move, () => stock)
  if ('error' in result) return
  const { deck, ...next } = result.state
  const ended = next.round !== board.round || (!next.room.length && !deck.length)
  const status = result.status === 'LOST' ? 'LOST' : ended ? 'WON' : 'ACTIVE'
  return { status, state: { ...next, offers: next.offers ?? [], round: board.round,
    remainingCards: board.remainingCards, shopping: !ended && next.shopping } } as const
}

export function coaching({ before, attack, cardId }: Review) {
  const monster = before.room.find(c => c.id === cardId)
  if (!monster) return
  const strike = attackPreview(before, monster.value, 'Strike')
  const damage = attack === 'STRIKE' && strike ? strike.damage : monster.value
  const cause = `You had ${before.hp} HP. ${attack === 'STRIKE' ? 'Striking' : 'Fighting barehanded'} cost ${damage} HP. `
  if (attack === 'PUNCH' && strike?.hp) return cause + `A weapon strike would have left you with ${strike.hp} HP.`
  const items = [...before.room, ...before.bag]
  const potion = items.find(c => c.suit === 'hearts' && before.hp + c.value > damage)
  if (!before.drank && potion) {
    const source = before.bag.includes(potion) ? 'in your bag' : 'in the room'
    return cause + `The potion ${source} could restore ${Math.min(20 - before.hp, potion.value)} HP for one action.`
  }
  const weapon = items.find(c => c.suit === 'diamonds' && monster.value - c.value < before.hp)
  if (weapon) return cause + `Equipping the weapon ${before.bag.includes(weapon) ? 'in your bag' : 'in the room'} lets you strike any rank and block up to ${weapon.value} damage.`
  if (before.escapes && before.remainingCards) return cause + `You had ${before.escapes} ${before.escapes === 1 ? 'escape' : 'escapes'} left. Fleeing would have avoided this fight.`
  if (before.limit !== null && monster.value > before.limit) return cause + `Your last strike limited you to rank ${before.limit} or lower. Try higher ranks first.`
  return cause + 'Try saving a potion or a stronger weapon for this fight.'
}

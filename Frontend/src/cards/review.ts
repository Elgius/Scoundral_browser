import { afterPoison, resolve, type Board, type Card, type Move } from './engine.ts'
import { shopProgress, type stockShop } from './economy.ts'
import { attackPreview } from './guide.ts'

// Unscored practice needs the Oracle window and any slots actually swapped
// in this room. The live board never receives these replay inputs.
export type ReplayJokers = { pool: Card[], swaps: number[], items: Card[] }
type PracticeBoard = Board & { practiceJokers?: ReplayJokers }

export type Review = {
  start: PracticeBoard
  stock: ReturnType<typeof stockShop>
  before: Board
  attack: 'STRIKE' | 'PUNCH' | 'POISON'
  cardId: string
}

// A replay ends at the room boundary. Never draw or request another hand.
export function rehearse(board: PracticeBoard, move: Move, stock: Review['stock']):
  { status: 'WON' | 'LOST' | 'ACTIVE', state: PracticeBoard } | undefined {
  if (move.type === 'ABANDON') return
  if (move.type === 'FLEE') {
    if (board.shopping || !board.remainingCards || !board.escapes) return
    const hp = afterPoison(board.hp, board.poison)
    return { status: hp ? 'WON' : 'LOST', state: { ...board, hp, ...(!hp && { poisonDeath: true }), escapes: board.escapes - 1, actions: board.actions + 1 } }
  }
  const { practiceJokers, ...visible } = board
  const inputs = practiceJokers && structuredClone(practiceJokers)
  const effect = move.type === 'JOKER' ? move.effect : undefined
  const rolls: number[] = []
  if (inputs && effect === 'TRICKSTER' && inputs.swaps.length) {
    rolls.push((inputs.swaps.shift()! + .5) / inputs.pool.length)
  }
  if (inputs && effect === 'IMPOSTOR' && inputs.items.length) {
    const item = inputs.items.shift()!
    rolls.push(item.suit === 'diamonds' ? .25 : .75, (item.value - 1.5) / 9)
  }
  const result = resolve({ ...visible, deck: inputs?.pool ?? [] }, move, () => stock, () => rolls.shift() ?? Math.random())
  if ('error' in result) return
  const { deck, ...next } = result.state
  if (inputs) inputs.pool = deck
  const ended = next.round !== board.round || (!next.room.length && !deck.length)
  const status = result.status === 'LOST' ? 'LOST' : ended ? 'WON' : 'ACTIVE'
  return { status, state: { ...next, ...(inputs && { practiceJokers: inputs }), offers: next.offers ?? [], round: board.round,
    remainingCards: board.remainingCards, shopping: !ended && next.shopping } } as const
}

export function coaching({ start, stock, before, attack, cardId }: Review) {
  if (attack === 'POISON') {
    const cure = !before.drankAntidote && [...before.room, ...before.bag].find(c => c.potionType === 'antidote')
    return `Poison dealt the final blow at ${before.poison} damage per action. ` +
      (cure && !before.shopping ? `An antidote was ${before.bag.includes(cure) ? 'in your bag' : 'in the room'}. Drink it before taking another action.`
        : 'Poison follows you when you flee. Save an antidote or fully block venomous attacks.')
  }
  const monster = before.room.find(c => c.id === cardId)
  if (!monster) return
  const strike = attackPreview(before, monster.value, 'Strike')
  const damage = attack === 'STRIKE' && strike ? Math.max(0, monster.value - before.weapon) : monster.value
  const cause = `You had ${before.hp} HP. ${attack === 'STRIKE' ? 'Striking' : 'Fighting barehanded'} cost ${damage} HP. `
  const target = `the ${monster.value} of ${monster.suit}`
  if (before.bag.some(card => card.effect === 'REAP')) {
    const outcome = !before.remainingCards && before.room.length === 1
      ? 'That would have won the run.' : `You’d have kept all ${before.hp} HP.`
    return cause + `The Grim Reaper Joker in your bag could have removed ${target} for free. ${outcome}`
  }
  const has = (effect: Card['effect']) => before.bag.some(c => c.effect === effect)
  if (has('IMPOSTOR')) return cause + `The Impostor in your bag could have turned ${target} into a weapon or potion before the fight.`
  if (has('MIRROR_MAGE') && before.room.some(c => c.monster && c.id !== cardId)) {
    return cause + `Mirror Mage could have made ${target} fight another monster without costing you HP.`
  }
  if (has('BLACKSMITH') && before.limit !== null && before.limit < monster.value &&
      attackPreview({ ...before, limit: null }, monster.value, 'Strike')?.hp) {
    return cause + 'The Blacksmith could have restored your weapon so you could survive this strike.'
  }
  if (has('TRICKSTER') && before.remainingCards) {
    return cause + `The Trickster could have swapped ${target} for a random card from the deck.`
  }
  if (start.bag.some(card => card.effect === 'REAP')) {
    return cause + `You started this room with a Grim Reaper Joker. You could have used it on ${target} instead to avoid this hit.`
  }
  // Stock may be preselected for a future visit. Only suggest a shop reached before the fatal move.
  const reachedShop = before.actions - start.actions >= shopProgress(start.actions).remaining
  const offeredReaper = start.shopping
    ? start.offers.some(card => card.effect === 'REAP')
    : reachedShop && stock.some(card => card.effect === 'REAP')
  if (offeredReaper) {
    return cause + `At this room’s shop, you could have chosen “Use now” on the Grim Reaper Joker to remove ${target} for free, or stored it for this fight.`
  }
  if (attack === 'PUNCH' && strike?.hp) return cause + `A weapon strike would have left you with ${strike.hp} HP.`
  const items = [...before.room, ...before.bag]
  // Both the preparation action and the following attack incur poison.
  const ticks = 2 * (before.poison ?? 0)
  const potion = items.find(c => c.suit === 'hearts' && c.potionType !== 'antidote'
    && Math.min(20, before.hp + c.value) > damage + ticks)
  if (!before.drank && potion) {
    const source = before.bag.includes(potion) ? 'in your bag' : 'in the room'
    return cause + `The potion ${source} could restore ${Math.min(20 - before.hp, potion.value)} HP for one action.`
  }
  const weapon = items.find(c => c.suit === 'diamonds' && Math.max(0, monster.value - c.value) + ticks < before.hp)
  if (weapon) return cause + `Equipping the weapon ${before.bag.includes(weapon) ? 'in your bag' : 'in the room'} lets you strike any rank and block up to ${weapon.value} damage.`
  if (before.escapes && before.remainingCards && before.hp > (before.poison ?? 0)) return cause + `You had ${before.escapes} ${before.escapes === 1 ? 'escape' : 'escapes'} left. Fleeing would have avoided this fight.`
  if (before.limit !== null && monster.value > before.limit) return cause + `Your last strike limited you to rank ${before.limit} or lower. Try higher ranks first.`
  return cause + 'Try saving a potion or a stronger weapon for this fight.'
}

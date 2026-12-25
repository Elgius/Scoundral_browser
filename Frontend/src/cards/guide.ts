import type { Card as Face, Board } from './engine.ts'
import { fight } from './combat.ts'
import { afterPoison, actionLimit, resolve, roomMoves, type GameState } from './engine.ts'
import { shopProgress } from './economy.ts'


// Stop at the next deal or shop. A shop can introduce new ways to survive.
// No hidden cards or future offers are needed to evaluate the current room.
function canFinishRoom(state: GameState): boolean {
  for (const move of roomMoves(state)) {
    const result = resolve(state, move, () => [])
    if ('error' in result || result.status === 'LOST') continue
    if (result.status === 'WON' || result.state.shopping || result.state.round !== state.round ||
        canFinishRoom(result.state)) return true
  }
  return false
}

export function guide(state: Board) {
  const { hp, room, bag, weapon, limit, drank, turn, actions, escapes, remainingCards } = state
  if (state.poison && !state.drankAntidote && [...room, ...bag].some(c => c.potionType === 'antidote')) {
    return { text: 'Drink an antidote to clear poison before it deals damage.' }
  }
  if (state.poison && hp <= state.poison) return { text: 'Poison is lethal this turn. Heal or cure it before taking another action.' }
  // Flee hints must not give away a monster’s hidden poison.
  const visibleRoom = room.map(card => card.poison ? { ...card, poison: undefined } : card)
  if (!state.shopping && escapes && remainingCards && !canFinishRoom({ ...state, room: visibleRoom, deck: [] })) {
    if (bag.some(c => c.effect === 'TRICKSTER' || c.effect === 'IMPOSTOR'
      || (c.effect === 'BLACKSMITH' && limit !== null)
      || (c.effect === 'MIRROR_MAGE' && room.filter(card => card.monster).length > 1))) {
      return { text: 'Check your bag for a Joker before fleeing.' }
    }
    return { flee: true, text: 'You can’t survive this room. Flee to keep playing.' }
  }
  if (!remainingCards && room.length === 1) return { text: 'Clear the last card to win.' }
  if (turn === actionLimit(state) - 1) return { text: 'Last action. Unplayed cards stay for the next room.' }
  if (shopProgress(actions).remaining === 1) return { text: 'The Joker Shop opens after your next action.' }
  if (hp < 10 && !drank && bag.some(c => c.suit === 'hearts' && c.potionType !== 'antidote')) {
    return { text: 'Low health. Open your bag to drink a potion for 1 action.' }
  }
  if (!weapon && room.some(c => c.suit === 'diamonds')) {
    return { text: 'Select a diamond to see how much damage it blocks.' }
  }
  if (limit !== null && room.some(c => c.monster && c.value > limit)) {
    return { text: `You can strike rank ${limit} or lower. A new weapon lets you strike any rank.` }
  }
  if (!weapon && room.some(c => c.monster)) {
    return { text: 'Unarmed? Select a monster to check the HP cost before fighting.' }
  }
  if ((drank || hp === 20) && room.some(c => c.suit === 'hearts' && c.potionType !== 'antidote')) {
    return { text: drank ? 'Already drank this room. Store a heart for later.' : 'At full health, store a heart for later.' }
  }
  return { text: weapon && room.some(c => c.monster)
    ? 'Try higher ranks first. After a strike, you can only strike that rank or lower.'
    : 'Select a card to preview your options. Clear the dungeon to win.' }
}

export function attackPreview(state: Board, rank: number, action: 'Strike' | 'Punch') {
  const result = fight({ ...state, limit: state.limit ?? Infinity }, rank, action)
  if (!result) return null
  const tick = result.hp > 0 ? state.poison ?? 0 : 0
  return { hp: afterPoison(result.hp, tick), damage: state.hp - result.hp + tick,
    limit: result.limit, gold: result.hp > 0 ? rank : 0 }
}

export function cardBadge(state: Board, card: Face, selected?: Face) {
  if (selected?.id === card.id) return
  if (selected?.suit === 'diamonds' && card.monster) {
    const damage = Math.max(0, card.value - selected.value)
    return damage ? `−${damage} HP` : 'Blocked'
  }
  if (selected?.monster && card.monster && state.weapon && selected.value <= (state.limit ?? Infinity)
    && card.value > selected.value && card.value <= (state.limit ?? Infinity)) return 'Locks on strike'
  if (selected && state.turn === actionLimit(state) - 1) return 'Stays'
  if (card.monster && state.limit !== null && card.value > state.limit) return 'No strike'
}

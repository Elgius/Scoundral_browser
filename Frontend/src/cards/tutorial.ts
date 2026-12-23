import { resolve, type GameState } from './engine.ts'
import { stockShop } from './economy.ts'

// The server and board use the same sequence. Opening the bag and selecting
// a card are UI interactions, so neither advances the saved lesson.
export const lessons = [
  { type: 'EQUIP', cardId: 'diamonds-4', hint: 'Survive all 44 cards to win. Select the Iron Hatchet and equip it. Diamonds block damage.' },
  { type: 'STRIKE', cardId: 'clubs-7', hint: 'Strike the Dire Wolf. Your hatchet blocks 4 of its 7 damage. Defeating it earns 7 gold.' },
  { type: 'DRINK', cardId: 'hearts-3', hint: 'Drink the Herbal Tonic to heal 3 HP. You can drink once per room. After three actions, untouched cards stay.' },
  { type: 'PUNCH', cardId: 'spades-8', hint: 'The Gargoyle stayed. Your last strike set wear to 7, so rank 8 is out of reach. Use bare hands for 8 HP. Wear stays at 7.' },
  { type: 'STORE', cardId: 'hearts-5', hint: 'Store the Crimson Flask for later. Putting a heart from the room into your bag costs one action.' },
  { type: 'DRINK', cardId: 'hearts-5', hint: 'Open the bag and drink the flask. Using a stored item costs an action, so two cards will carry over.' },
  { type: 'STRIKE', cardId: 'clubs-2', hint: 'Strike the Green Slime. You block all damage, but your next strike can only hit rank 2 or lower.' },
  { type: 'EQUIP', cardId: 'diamonds-3', hint: 'Equip the Hunter’s Sling. Even a weaker weapon can help. It resets wear so you can strike any rank.' },
  { type: 'STRIKE', cardId: 'clubs-6', hint: 'Strike the Goblin Rogue. The sling blocks 3 damage. Check the shop countdown after this fight.' },
  { type: 'FLEE', hint: 'Flee this room. You have three escapes per run. This counts as action 10 and brings the Joker Shop.' },
] as const

export function finished(state: GameState) {
  return state.actions >= lessons.length + 3
}

export function teach(state: GameState, move: Parameters<typeof resolve>[1]) {
  const target = lessons[state.actions]
  if (finished(state) || move.type === 'ABANDON' ||
      (target ? move.type !== target.type || ('cardId' in target &&
        (!('cardId' in move) || move.cardId !== target.cardId)) : move.type === 'FLEE')) {
    return { error: 'FOLLOW_LESSON' }
  }
  // Offer the same affordable weapons and potions each time.
  return resolve(state, move, () => stockShop(() => 0))
}

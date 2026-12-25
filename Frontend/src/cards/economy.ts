export const FIRST_SHOP = 10
export const SHOP_DELAY = 5

export function shopProgress(actions: number) {
  let interval = FIRST_SHOP
  let elapsed = actions
  while (elapsed >= interval) {
    elapsed -= interval
    interval += SHOP_DELAY
  }
  return { interval, remaining: interval - elapsed }
}

const weapons = ['Jester’s Dagger', 'Harlequin Hammer', 'Fool’s Greataxe', 'Joker’s Excalibur']
const potions = ['Jester’s Brew', 'Harlequin Tonic', 'Fool’s Elixir', 'Joker’s Heart']

export const abilities = {
  REAP: ['Grim Reaper', 'Remove one room card.', 1],
  TIME_THIEF: ['Time Thief', 'Gain a fourth action this room.', 0],
  TRICKSTER: ['The Trickster', 'Swap one room card with a random deck card.', 1],
  ORACLE: ['The Oracle', 'See the next four cards in draw order.', 0],
  MIRROR_MAGE: ['Mirror Mage', 'Subtract the weaker monster’s rank from the stronger one. Ties destroy both.', 2],
  BLACKSMITH: ['The Blacksmith', 'Remove the strike limit from a worn weapon.', 0],
  IMPOSTOR: ['The Impostor', 'Turn a monster into a random weapon or potion.', 1],
} as const
export type Effect = keyof typeof abilities

export type StockItem = {
  name: string, suit: 'hearts' | 'diamonds' | 'spades', index: number,
  value: number, price: number, effect?: Effect,
}

function items(names: string[], suit: 'diamonds' | 'hearts', base: number): StockItem[] {
  return names.map((name, index) => {
    const value = base + index
    return { name, suit, index, value, price: value * 2 }
  })
}

const weaponStock = items(weapons, 'diamonds', 11)
const potionStock = items(potions, 'hearts', 5)
export const prices: Record<Effect, number> = {
  REAP: 0, TIME_THIEF: 6, TRICKSTER: 8, ORACLE: 4, MIRROR_MAGE: 14, BLACKSMITH: 10, IMPOSTOR: 16,
}
const specials = (Object.keys(abilities) as Effect[]).map((effect, index): StockItem => ({
  name: abilities[effect][0], effect, suit: 'spades', index, value: 0, price: prices[effect],
}))
export const jokerCatalog = [...weaponStock, ...potionStock, ...specials]

export const tutorialStock = [...weaponStock.slice(0, 2), ...potionStock.slice(0, 2), specials[0]]

export function stockShop(random = Math.random): StockItem[] {
  const count = 2 + Math.floor(random() * 4)
  const pool = [...jokerCatalog]
  return Array.from({ length: count }, () => pool.splice(Math.floor(random() * pool.length), 1)[0])
}

export function advanceRun(run: { actions: number, gold: number }, reward: number, finished: boolean) {
  const actions = run.actions + 1
  return {
    actions,
    gold: run.gold + reward,
    shopping: !finished && shopProgress(run.actions).remaining === 1,
  }
}

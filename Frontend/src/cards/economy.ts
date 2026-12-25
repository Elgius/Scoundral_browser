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

export type StockItem = {
  name: string, suit: 'hearts' | 'diamonds' | 'spades', index: number,
  value: number, price: number, effect?: 'REAP',
}

function items(names: string[], suit: 'diamonds' | 'hearts', base: number): StockItem[] {
  return names.map((name, index) => {
    const value = base + index
    return { name, suit, index, value, price: value * 2 }
  })
}

const weaponStock = items(weapons, 'diamonds', 11)
const potionStock = items(potions, 'hearts', 5)
const reaper: StockItem = { name: 'Grim Reaper', effect: 'REAP', suit: 'spades', index: 0, value: 0, price: 0 }
export const jokerCatalog = [...weaponStock, ...potionStock, reaper]

export function stockShop(random = Math.random): StockItem[] {
  function pair(stock: StockItem[]) {
    const pool = [...stock]
    return [0, 1].map(() => pool.splice(Math.floor(random() * pool.length), 1)[0])
  }
  return [...pair(weaponStock), ...pair(potionStock), reaper]
}

export function advanceRun(run: { actions: number, gold: number }, reward: number, finished: boolean) {
  const actions = run.actions + 1
  return {
    actions,
    gold: run.gold + reward,
    shopping: !finished && shopProgress(run.actions).remaining === 1,
  }
}

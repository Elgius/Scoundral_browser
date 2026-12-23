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

export function stockShop(random = Math.random) {
  function pair(names: string[], suit: 'diamonds' | 'hearts', base: number) {
    const indices = names.map((_, i) => i)
    return [0, 1].map(() => {
      const [index] = indices.splice(Math.floor(random() * indices.length), 1)
      const value = base + index
      return { name: names[index], suit, index, value, price: value * 2 }
    })
  }
  return [...pair(weapons, 'diamonds', 11), ...pair(potions, 'hearts', 5)]
}

export function advanceRun(run: { actions: number, gold: number }, reward: number, finished: boolean) {
  const actions = run.actions + 1
  return {
    actions,
    gold: run.gold + reward,
    shopping: !finished && shopProgress(run.actions).remaining === 1,
  }
}

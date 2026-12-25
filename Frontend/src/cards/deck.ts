import { suits, type Card, type PlayingDeck } from './engine.ts'

function randomIndex(size: number) {
  const random = new Uint32Array(1)
  do {
    crypto.getRandomValues(random)
  } while (random[0] >= Math.floor(2 ** 32 / size) * size)
  return random[0] % size
}

export function buildDeck(playingDeck: PlayingDeck) {
  const initialDeck: Card[] = suits.flatMap(suit => {
    const monster = suit === 'clubs' || suit === 'spades'
    return Array.from({ length: monster ? 13 : 9 }, (_, i) => ({
      id: `${suit}-${i + 2}`, suit, value: i + 2, monster,
    }))
  })

  // Fisher-Yates with rejection sampling to keep every index equally likely.
  for (let n = initialDeck.length; n > 1; n--) {
    const i = randomIndex(n)
    ;[initialDeck[n - 1], initialDeck[i]] = [initialDeck[i], initialDeck[n - 1]]
  }

  if (playingDeck === 'green') {
    // Choose ranks independently of draw order so antidotes aren't front-loaded.
    const potions = initialDeck.filter(card => card.suit === 'hearts')
    for (const card of potions) card.potionType = 'health'
    const count = 2 + randomIndex(4)
    for (let n = 0; n < count; n++) {
      const [card] = potions.splice(randomIndex(potions.length), 1)
      card.potionType = 'antidote'
    }
    for (const card of initialDeck) {
      if (!card.monster || randomIndex(10) >= 3) continue
      const roll = randomIndex(10)
      card.poison = roll < 6 ? 1 : roll < 9 ? 2 : 3
    }
  }

  return initialDeck
}

import timethief from '../../art/jokers/variants/time-thief.webp'
import trickster from '../../art/jokers/variants/trickster.webp'
import oracle from '../../art/jokers/variants/oracle.webp'
import mirrormage from '../../art/jokers/variants/mirror-mage.webp'
import blacksmith from '../../art/jokers/variants/blacksmith.webp'
import impostor from '../../art/jokers/variants/impostor.webp'
import reaper from '../../art/jokers/variants/reaper.webp'
import weapons from '../../art/jokers/weapons-dark.webp'
import potions from '../../art/jokers/potions-dark.webp'
import type { Offer } from '../api'

export const artwork = {
  REAP: reaper, TIME_THIEF: timethief, TRICKSTER: trickster, ORACLE: oracle,
  MIRROR_MAGE: mirrormage, BLACKSMITH: blacksmith, IMPOSTOR: impostor,
}

export function warmShop() {
  for (const src of [weapons, potions, reaper]) {
    const image = new Image()
    image.fetchPriority = 'low'
    image.src = src
  }
}

// The two painted sheets have slightly different row boundaries.
export function jokerFace(item: Offer) {
  if (item.effect) return {
    ...item, monster: false,
    style: { backgroundImage: `url(${artwork[item.effect]})`, backgroundSize: '100% 100%', backgroundPosition: 'center' },
  }
  const weapon = item.suit === 'diamonds'
  const rows = weapon ? [18, 726, 1508] : [18, 764, 1512]
  const row = Math.floor(item.index / 2)
  const x = item.index % 2 ? 521 : 10
  const y = rows[row]
  const width = 492
  const height = rows[row + 1] - y - (row ? 0 : 16)
  return {
    ...item, monster: false,
    style: {
      backgroundImage: `url(${weapon ? weapons : potions})`,
      backgroundSize: `${102400 / width}% ${153600 / height}%`,
      backgroundPosition: `${100 * x / (1024 - width)}% ${100 * y / (1536 - height)}%`,
    },
  }
}

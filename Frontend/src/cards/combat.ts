export function equip(weapon: number) {
  return { weapon, limit: Infinity }
}

type Fighter = ReturnType<typeof equip> & { hp: number }

export function fight({ hp, weapon, limit }: Fighter, rank: number, action: 'Strike' | 'Punch') {
  if (action === 'Punch') return { hp: hp - rank, weapon, limit }
  if (!weapon || rank > limit) return null
  return { hp: hp - Math.max(0, rank - weapon), weapon, limit: rank }
}

export function weaponWarning({ weapon, limit }: ReturnType<typeof equip>, power: number) {
  const belowPower = power < weapon
  const belowWear = Number.isFinite(limit) && power < limit
  if (belowPower && belowWear) return `Below your weapon’s power (${weapon}) and wear limit (${limit}).`
  if (belowPower) return `Below your weapon’s power (${weapon}).`
  if (belowWear) return `Below your weapon’s wear limit (${limit}).`
  return null
}

export const FLEE_LIMIT = 3

export function flee<T>({ room, deck, escapes }: { room: T[], deck: T[], escapes: number }) {
  if (escapes <= 0 || !deck.length || !room.length) return null
  const pile = [...deck, ...room]
  return { escapes: escapes - 1, room: pile.slice(0, 4), deck: pile.slice(4) }
}

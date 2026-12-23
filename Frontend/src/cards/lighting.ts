import type { Board } from './engine.ts'

type Situation = Pick<Board, 'room' | 'hp' | 'limit' | 'weapon' | 'remainingCards'>

export function lighting({ room, hp, limit, weapon, remainingCards }: Situation,
  status: string, mustFlee = false) {
  const active = status === 'ACTIVE'
  const surrounded = room.length > 0 && room.every(c => c.monster)
  const vulnerable = !weapon || (limit !== null && limit < 7)
  return {
    danger: active && (mustFlee || (surrounded && hp < 12 && vulnerable)),
    health: !active ? 'normal' : hp < 5 ? 'critical' : hp < 10 ? 'low' : 'normal',
    final: active && !remainingCards,
    outcome: status === 'WON' ? 'victory' : status === 'LOST' ? 'defeat' : undefined,
  }
}

import type { Card } from './engine.ts'

// The engine keeps a compact room. Preserve the original deal order in
// the view only, so removing a card cannot move another into its hit area.
export function slots<T extends Card>(order: string[], room: T[]) {
  const ids = room.every(c => order.includes(c.id)) ? order : room.map(c => c.id)
  return Array.from({ length: 4 }, (_, i) => room.find(c => c.id === ids[i]))
}

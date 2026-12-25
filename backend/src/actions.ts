import type { Move } from '../../Frontend/src/cards/engine'
export { resolve } from '../../Frontend/src/cards/engine.ts'

type Command = Move & { actionId: string, version: number }

export function parseCommand(input: unknown): Command | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const { actionId, version, type, cardId, mode } = input as Record<string, unknown>
  if (typeof actionId !== 'string' || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(actionId)
    || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null
  const size = Object.keys(input).length
  if (type === 'FLEE' || type === 'CLOSE_SHOP' || type === 'ABANDON') {
    return size === 3 ? { actionId, version, type } : null
  }
  if (typeof cardId !== 'string' || !cardId || cardId.length > 80) return null
  if (type === 'PURCHASE' && size === 5 && (mode === 'STORE' || mode === 'USE')) {
    return { actionId, version, type, cardId, mode }
  }
  if (size === 4 && (type === 'REAP' || type === 'DRINK' || type === 'EQUIP' || type === 'STORE' || type === 'STRIKE' || type === 'PUNCH')) {
    return { actionId, version, type, cardId }
  }
  return null
}

// Allow a full shop interval, plus purchases and closing the shop.
// Accept old single-move clients while the checkpoint client rolls out.
export function parseCheckpoint(input: unknown) {
  if (!input || typeof input !== 'object' || !('moves' in input)) {
    const command = parseCommand(input)
    return command && { actionId: command.actionId, version: command.version, moves: [command] }
  }
  const { actionId, version, moves } = input as Record<string, unknown>
  if (Object.keys(input).length !== 3 || !Array.isArray(moves) || !moves.length || moves.length > 40) return null
  const commands: Command[] = []
  for (const move of moves) {
    if (!move || typeof move !== 'object' || Array.isArray(move) || 'actionId' in move || 'version' in move) return null
    const command = parseCommand({ ...move, actionId, version })
    if (!command) return null
    commands.push(command)
  }
  return { actionId: commands[0].actionId, version: commands[0].version, moves: commands }
}

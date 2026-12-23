import { PrismaNeon } from '@prisma/adapter-neon'
import { PrismaClient } from './generated/prisma/client'

// Keep WebSocket connections scoped to the Worker request.
export function createDb(env: Env) {
  const adapter = new PrismaNeon({ connectionString: env.NEON_DB })
  return new PrismaClient({ adapter })
}

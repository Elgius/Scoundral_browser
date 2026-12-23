import { config } from 'dotenv'
import { defineConfig } from 'prisma/config'

config({ path: '.dev.vars', quiet: true })

// Prisma Migrate needs a direct connection. Client generation can run offline.
const direct = process.env.NEON_DB ? new URL(process.env.NEON_DB) : undefined
if (direct) direct.hostname = direct.hostname.replace(/-pooler\./, '.')

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: direct?.href ?? '' },
})

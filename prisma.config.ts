import { defineConfig } from 'prisma/config'

// The CLI needs a direct connection for schema changes. Client generation works without a URL.
export default defineConfig({
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '' },
  schema: 'prisma/schema.prisma',
})

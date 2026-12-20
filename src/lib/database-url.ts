/**
 * Connection defaults for Neon serverless Postgres.
 *
 * Neon suspends the compute after a few minutes of inactivity (scale-to-zero)
 * and the first connection has to wait while it wakes up. Prisma's defaults
 * (connect_timeout=5s, pool_timeout=10s) are too tight for that: the first
 * connection fails with P1001 and the queries queued behind it fail with
 * P2024. Neon recommends 15s for both:
 * https://neon.com/docs/connect/connection-latency
 *
 * Values already present in DATABASE_URL always win, so the environment can
 * still tune or disable them without a code change.
 */

const CONNECTION_DEFAULTS: Readonly<Record<string, string>> = {
  connect_timeout: '15',
  pool_timeout: '15',
}

const POSTGRES_PROTOCOLS = new Set(['postgresql:', 'postgres:'])

export function withConnectionDefaults(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined

  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    // Let Prisma surface its own validation error for malformed values.
    return rawUrl
  }

  if (!POSTGRES_PROTOCOLS.has(url.protocol)) return rawUrl

  for (const [key, value] of Object.entries(CONNECTION_DEFAULTS)) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, value)
  }

  return url.toString()
}

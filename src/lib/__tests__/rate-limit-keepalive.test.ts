// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  deleteMany: vi.fn(),
  refreshDefaultStandings: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock('@upstash/redis', () => ({
  Redis: class {
    set = mocks.set
  },
}))
vi.mock('@/lib/prisma', () => ({ prisma: { jobOffer: { deleteMany: mocks.deleteMany } } }))
vi.mock('@/lib/refresh-sports-standings', () => ({
  refreshDefaultStandings: mocks.refreshDefaultStandings,
}))
vi.mock('@/lib/logger', () => ({
  logger: { error: mocks.loggerError, warn: vi.fn(), info: vi.fn() },
}))

const CRON_SECRET = 'test-cron-secret'

function configureStore() {
  vi.stubEnv('KV_REST_API_URL', 'https://redis.example.com')
  vi.stubEnv('KV_REST_API_TOKEN', 'test-token')
}

async function runCron(authorization = `Bearer ${CRON_SECRET}`) {
  const { GET } = await import('@/app/api/cron/purge-jobs/route')
  return GET(new Request('http://localhost/api/cron/purge-jobs', { headers: { authorization } }))
}

beforeEach(() => {
  // The Redis client is created when the module loads, from the environment.
  vi.resetModules()
  vi.resetAllMocks()
  vi.stubEnv('CRON_SECRET', CRON_SECRET)
  mocks.set.mockResolvedValue('OK')
  mocks.deleteMany.mockResolvedValue({ count: 2 })
  mocks.refreshDefaultStandings.mockResolvedValue({ refreshed: 0, total: 0, results: [] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('daily rate limit store keepalive', () => {
  it('writes to the store and reports it as ok', async () => {
    configureStore()
    const response = await runCron()

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ recordsDeleted: 2, rateLimitStore: 'ok' })
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith('rl:keepalive', expect.any(String))
  })

  it('still runs when the database cleanup fails', async () => {
    configureStore()
    mocks.deleteMany.mockRejectedValue(new Error('database unavailable'))

    expect((await runCron()).status).toBe(500)
    expect(mocks.set).toHaveBeenCalledOnce()
  })

  it('logs an unreachable store without blocking the cleanup', async () => {
    configureStore()
    mocks.set.mockRejectedValue(new Error('getaddrinfo ENOTFOUND'))
    const response = await runCron()

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ recordsDeleted: 2, rateLimitStore: 'failed' })
    expect(mocks.loggerError).toHaveBeenCalledWith(
      expect.stringContaining('Rate limit store unreachable'),
      expect.anything(),
    )
  })

  it('gives up on a store that never answers', async () => {
    configureStore()
    vi.useFakeTimers()
    mocks.set.mockReturnValue(new Promise(() => {}))
    const pending = runCron()
    await vi.waitFor(() => expect(mocks.set).toHaveBeenCalled())
    await vi.advanceTimersByTimeAsync(10_000)

    expect(await (await pending).json()).toMatchObject({ recordsDeleted: 2, rateLimitStore: 'failed' })
  })

  it('reports a missing configuration as disabled', async () => {
    const response = await runCron()

    expect(await response.json()).toMatchObject({ rateLimitStore: 'disabled' })
    expect(mocks.set).not.toHaveBeenCalled()
  })

  it('does nothing without the cron secret', async () => {
    configureStore()

    expect((await runCron('Bearer wrong')).status).toBe(401)
    expect(mocks.set).not.toHaveBeenCalled()
    expect(mocks.deleteMany).not.toHaveBeenCalled()
  })
})

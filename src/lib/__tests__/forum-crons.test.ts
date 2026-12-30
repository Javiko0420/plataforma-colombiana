// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => {
  const forum = { findMany: vi.fn(), updateMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), count: vi.fn() }
  const forumPost = { deleteMany: vi.fn() }
  const forumComment = { deleteMany: vi.fn() }
  const jobOffer = { deleteMany: vi.fn() }
  return { forum, forumPost, forumComment, jobOffer, $transaction: vi.fn(), refreshDefaultStandings: vi.fn() }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks }))
vi.mock('@/lib/refresh-sports-standings', () => ({ refreshDefaultStandings: mocks.refreshDefaultStandings }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))

import * as renew from '@/app/api/cron/renew-forums/route'
import * as purgeForums from '@/app/api/cron/purge-forum-content/route'
import * as purgeJobs from '@/app/api/cron/purge-jobs/route'
import * as standings from '@/app/api/cron/refresh-sports-standings/route'

const SECRET = 'cron-test-secret'
/** 23:59 in Brisbane on 30 December. */
const RUN_AT = new Date('2026-12-30T13:59:00Z')

function request(authorization?: string) {
  return new NextRequest('http://localhost/api/cron/x', {
    headers: authorization ? { authorization } : {},
  })
}
const authorized = () => request(`Bearer ${SECRET}`)

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: RUN_AT, toFake: ['Date'] })
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('CRON_SECRET', SECRET)
  mocks.$transaction.mockImplementation((run: (tx: typeof mocks) => unknown) => run(mocks))
  mocks.forum.count.mockResolvedValue(0)
  mocks.forum.findMany.mockResolvedValue([])
  mocks.forum.updateMany.mockResolvedValue({ count: 0 })
  mocks.forum.create.mockImplementation(async ({ data }) => ({ id: data.slug, ...data }))
  for (const model of [mocks.forum, mocks.forumPost, mocks.forumComment, mocks.jobOffer]) {
    model.deleteMany.mockResolvedValue({ count: 0 })
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe.each([
  ['renew-forums', renew.GET],
  ['purge-forum-content', purgeForums.GET],
  ['purge-jobs', purgeJobs.GET],
  ['refresh-sports-standings', standings.POST],
])('%s authorization', (_name, handler) => {
  function expectNothingRan() {
    expect(mocks.$transaction).not.toHaveBeenCalled()
    expect(mocks.forum.findMany).not.toHaveBeenCalled()
    expect(mocks.jobOffer.deleteMany).not.toHaveBeenCalled()
    expect(mocks.refreshDefaultStandings).not.toHaveBeenCalled()
  }

  it.each([undefined, 'Bearer wrong', SECRET])('rejects %s', async (authorization) => {
    expect((await handler(request(authorization))).status).toBe(401)
    expectNothingRan()
  })

  it.each([undefined, 'Bearer undefined', 'Bearer '])(
    'rejects %s when CRON_SECRET is not configured',
    async (authorization) => {
      vi.stubEnv('CRON_SECRET', undefined)
      expect((await handler(request(authorization))).status).toBe(401)
      expectNothingRan()
    },
  )
})

describe('renew-forums', () => {
  it('runs on the GET request Vercel sends in production', async () => {
    const response = await renew.GET(authorized())

    expect(response.status).toBe(200)
    expect(mocks.forum.create).toHaveBeenCalledTimes(2)
  })

  // The scheduler may fire a little early or late, even past midnight.
  it.each(['2026-12-30T13:10:00Z', '2026-12-30T13:59:00Z', '2026-12-30T14:40:00Z'])(
    'opens the 31 December forums for the whole Brisbane day when run at %s',
    async (now) => {
      vi.setSystemTime(new Date(now))
      await renew.GET(authorized())

      const created = mocks.forum.create.mock.calls.map(([{ data }]) => data)
      expect(created.map((f) => f.slug)).toEqual(['daily-1-2026-12-31', 'daily-2-2026-12-31'])
      for (const forum of created) {
        expect(forum.startDate.toISOString()).toBe('2026-12-30T14:00:00.000Z')
        expect(forum.endDate.toISOString()).toBe('2026-12-31T13:59:59.999Z')
      }
    },
  )

  it('keeps the names set by the admins', async () => {
    mocks.forum.findMany.mockResolvedValue([{ topic: 'DAILY_2', name: 'Charlemos', description: 'De todo' }])
    await renew.GET(authorized())

    expect(mocks.forum.create.mock.calls[1][0].data).toMatchObject({ name: 'Charlemos', description: 'De todo' })
  })

  it('opens the forums of the current day when run by hand in the afternoon', async () => {
    vi.setSystemTime(new Date('2026-12-30T05:00:00Z'))
    await renew.GET(authorized())

    expect(mocks.forum.create.mock.calls[0][0].data.slug).toBe('daily-1-2026-12-30')
  })

  it('looks for forums of that day and for open ones that are not ending yet', async () => {
    await renew.GET(authorized())

    expect(mocks.forum.count).toHaveBeenCalledWith({
      where: {
        OR: [
          { slug: { in: ['daily-1-2026-12-31', 'daily-2-2026-12-31'] } },
          { isActive: true, endDate: { gt: new Date('2026-12-30T15:59:00Z') } },
        ],
      },
    })
  })

  it('gives Neon time to wake up before starting the transaction', async () => {
    await renew.GET(authorized())

    const [, options] = mocks.$transaction.mock.calls[0]
    expect(options.maxWait).toBeGreaterThanOrEqual(15_000)
    expect(options.timeout).toBeGreaterThanOrEqual(15_000)
  })

  it('leaves the forums alone when they do not need renewal', async () => {
    mocks.forum.count.mockResolvedValue(2)
    const response = await renew.GET(authorized())

    expect(response.status).toBe(200)
    expect(mocks.forum.updateMany).not.toHaveBeenCalled()
    expect(mocks.forum.create).not.toHaveBeenCalled()
  })

  it('archives and creates inside one transaction', async () => {
    mocks.$transaction.mockResolvedValue({ archived: 0, created: [] })
    await renew.GET(authorized())

    expect(mocks.forum.updateMany).not.toHaveBeenCalled()
    expect(mocks.forum.create).not.toHaveBeenCalled()
  })

  // The purge counts from endDate: without this, months of posts written after
  // it would be deleted at the next purge instead of being kept for 7 days.
  it('moves the end of overdue forums to now before archiving them', async () => {
    await renew.GET(authorized())

    const [overdue, archive] = mocks.forum.updateMany.mock.calls.map(([args]) => args)
    expect(overdue).toEqual({
      where: { isActive: true, endDate: { lt: new Date('2026-12-30T11:59:00Z') } },
      data: { endDate: RUN_AT },
    })
    expect(archive).toEqual({ where: { isActive: true }, data: { isActive: false, isArchived: true } })
  })
})

describe('purge-forum-content', () => {
  it('runs on GET and deletes only archived forums that ended over 7 days ago', async () => {
    mocks.forum.findMany.mockResolvedValue([{ id: 'old' }])
    const response = await purgeForums.GET(authorized())

    expect(response.status).toBe(200)
    expect(mocks.forum.findMany.mock.calls[0][0].where).toEqual({
      isArchived: true,
      endDate: { lt: new Date('2026-12-23T13:59:00Z') },
    })
    expect(mocks.forum.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['old'] } } })
  })
})

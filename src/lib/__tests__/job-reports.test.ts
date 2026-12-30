// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'

const mocks = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  checkRateLimit: vi.fn(),
  adminSession: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    jobOffer: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    report: { count: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}))

vi.mock('@/lib/get-auth-user', () => ({ getAuthUser: mocks.getAuthUser }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitHeaders: () => ({ 'Retry-After': '60' }),
}))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/admin-auth', () => ({ getAuthorizedAdminSession: mocks.adminSession }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { POST } from '@/app/api/jobs/[id]/report/route'
import { adminDeleteJobOffer, clearJobReports, getAdminJobOffers } from '@/app/(main)/admin/empleos/actions'

function report(body: unknown) {
  const request = new NextRequest('http://localhost/api/jobs/job-1/report', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  return POST(request, { params: Promise.resolve({ id: 'job-1' }) })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getAuthUser.mockResolvedValue({ id: 'user-1', role: 'USER' })
  mocks.checkRateLimit.mockResolvedValue({ success: true })
  mocks.prisma.jobOffer.findFirst.mockResolvedValue({ userId: 'owner-1' })
  mocks.prisma.$transaction.mockResolvedValue([])
})

describe('POST /api/jobs/[id]/report', () => {
  it('stores the report under the signed-in user', async () => {
    const response = await report({ reason: 'MISINFORMATION', details: ' Pide dinero ', reporterId: 'someone-else' })
    expect(response.status).toBe(201)
    expect(mocks.prisma.report.create).toHaveBeenCalledWith({
      data: { reason: 'MISINFORMATION', details: 'Pide dinero', reporterId: 'user-1', jobOfferId: 'job-1' },
    })
  })

  it('only looks up published offers', async () => {
    await report({ reason: 'SPAM' })
    expect(mocks.prisma.jobOffer.findFirst.mock.calls[0][0].where).toEqual({
      id: 'job-1',
      deletedAt: null,
      expiresAt: { gt: expect.any(Date) },
    })
  })

  it.each([
    ['no session', 401, () => mocks.getAuthUser.mockResolvedValue(null)],
    ['too many reports', 429, () => mocks.checkRateLimit.mockResolvedValue({ success: false })],
    ['a missing offer', 404, () => mocks.prisma.jobOffer.findFirst.mockResolvedValue(null)],
    ['their own offer', 403, () => mocks.prisma.jobOffer.findFirst.mockResolvedValue({ userId: 'user-1' })],
  ])('rejects %s with %i and stores nothing', async (_name, status, arrange) => {
    arrange()
    expect((await report({ reason: 'SPAM' })).status).toBe(status)
    expect(mocks.prisma.report.create).not.toHaveBeenCalled()
  })

  it.each([
    ['an unknown reason', { reason: 'NOPE' }],
    ['details that are too long', { reason: 'SPAM', details: 'a'.repeat(501) }],
    ['invalid JSON', '{'],
  ])('rejects %s with 400', async (_name, body) => {
    expect((await report(body)).status).toBe(400)
    expect(mocks.prisma.report.create).not.toHaveBeenCalled()
  })

  it('answers 409 to a repeated report', async () => {
    mocks.prisma.report.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' }),
    )
    expect((await report({ reason: 'SPAM' })).status).toBe(409)
  })

  it('hides internal errors', async () => {
    mocks.prisma.report.create.mockRejectedValue(new Error('connection string leaked'))
    const response = await report({ reason: 'SPAM' })
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('leaked')
  })
})

describe('moderating reported offers', () => {
  it.each([
    ['clearing', clearJobReports, 'DISMISSED'],
    ['deleting', adminDeleteJobOffer, 'RESOLVED'],
  ])('%s closes only the pending reports of that offer', async (_name, action, status) => {
    mocks.adminSession.mockResolvedValue({ user: { id: 'admin-1', role: 'MODERATOR' } })
    mocks.prisma.jobOffer.findUnique.mockResolvedValue({ title: 'x', deletedAt: null })
    expect(await action('job-1')).toEqual({ success: true })
    expect(mocks.prisma.report.updateMany).toHaveBeenCalledWith({
      where: { jobOfferId: 'job-1', status: 'PENDING' },
      data: { status, reviewedBy: 'admin-1' },
    })
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })

  it('keeps the original date when confirming abuse on a withdrawn offer', async () => {
    const deletedAt = new Date('2026-12-01T00:00:00Z')
    mocks.adminSession.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
    mocks.prisma.jobOffer.findUnique.mockResolvedValue({ title: 'x', deletedAt })
    await adminDeleteJobOffer('job-1')
    expect(mocks.prisma.jobOffer.update).toHaveBeenCalledWith({ where: { id: 'job-1' }, data: { deletedAt } })
  })

  it('rejects people who are not moderators', async () => {
    mocks.adminSession.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } })
    await expect(clearJobReports('job-1')).rejects.toThrow()
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
  })

  it('lists withdrawn offers with pending reports, most reported first', async () => {
    mocks.adminSession.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
    mocks.prisma.jobOffer.findMany.mockResolvedValue([
      { id: 'a', reports: [] },
      { id: 'b', deletedAt: new Date(), reports: [{}, {}] },
    ])
    const result = await getAdminJobOffers()
    expect(result.data?.map((job) => job.id)).toEqual(['b', 'a'])
    expect(mocks.prisma.jobOffer.findMany.mock.calls[0][0].where).toEqual({
      OR: [{ deletedAt: null }, { reports: { some: { status: 'PENDING' } } }],
    })
  })
})

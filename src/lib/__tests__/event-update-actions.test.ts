// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  getAuthorizedAdminSession: vi.fn(),
  prisma: {
    event: { findUnique: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma, default: mocks.prisma }))
vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/admin-auth', () => ({ getAuthorizedAdminSession: mocks.getAuthorizedAdminSession }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { updateEvent } from '@/app/(main)/eventos/actions'
import { adminUpdateEvent } from '@/app/(main)/admin/eventos/actions'

type UpdateAction = typeof updateEvent
type UpdateInput = Parameters<UpdateAction>[1]

const EVENT_DATE = '2030-05-01T18:00:00.000Z'

/** Server Actions receive raw client input, so tests must bypass the static type. */
const untrusted = (value: unknown) => value as UpdateInput

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getServerSession.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } })
  mocks.getAuthorizedAdminSession.mockResolvedValue({ user: { id: 'admin-1', role: 'MODERATOR' } })
  mocks.prisma.event.findUnique.mockResolvedValue({ id: 'event-1', userId: 'user-1', imageUrl: null })
  mocks.prisma.event.update.mockResolvedValue({ id: 'event-1' })
})

const actions: [string, UpdateAction][] = [
  ['updateEvent', updateEvent],
  ['adminUpdateEvent', adminUpdateEvent],
]

describe.each(actions)('%s input allowlist', (_name, action) => {
  it.each([
    ['ranking', { ranking: 1 }],
    ['isHidden', { isHidden: false }],
    ['userId', { userId: 'user-2' }],
    ['id', { id: 'event-2' }],
    ['createdAt', { createdAt: EVENT_DATE }],
    ['user relation', { user: { update: { name: 'x' } } }],
    ['reports relation', { reports: { deleteMany: {} } }],
  ])('rejects the non-editable field %s without writing', async (_field, extra) => {
    const result = await action('event-1', untrusted({ title: 'Asado', ...extra }))
    expect(result.success).toBe(false)
    expect(mocks.prisma.event.update).not.toHaveBeenCalled()
    expect(mocks.prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it.each([
    ['null input', null],
    ['array input', []],
    ['object title', { title: { set: 'x' } }],
    ['string price', { ticketPrice: '10' }],
    ['invalid date', { eventDate: 'mañana' }],
  ])('rejects %s without writing', async (_case, input) => {
    const result = await action('event-1', untrusted(input))
    expect(result.success).toBe(false)
    expect(mocks.prisma.event.update).not.toHaveBeenCalled()
  })

  it('writes every editable field', async () => {
    const data = {
      title: 'Asado',
      description: 'Comida y música',
      category: 'CULTURAL',
      location: 'Brisbane',
      imageUrl: null,
      ticketLink: 'https://example.com/entradas',
      ticketPrice: 12.5,
    }
    expect((await action('event-1', { ...data, eventDate: EVENT_DATE })).success).toBe(true)
    expect(mocks.prisma.event.update).toHaveBeenCalledWith({
      where: { id: 'event-1' },
      data: { ...data, eventDate: new Date(EVENT_DATE) },
    })
  })

  it('accepts the undefined optional fields the edit form sends', async () => {
    const input = { title: 'Asado', imageUrl: undefined, ticketLink: undefined, ticketPrice: undefined }
    expect((await action('event-1', input)).success).toBe(true)
  })
})

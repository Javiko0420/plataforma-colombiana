import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  prisma: { $queryRaw: vi.fn(), event: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma, default: mocks.prisma }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/get-auth-user', () => ({ getAuthUserId: vi.fn() }))
vi.mock('@/components/providers/dialog-provider', () => ({ useDialog: () => ({ confirm: vi.fn(), notify: vi.fn() }) }))
vi.mock('@/app/(main)/eventos/actions', () => ({ deleteEvent: vi.fn() }))
vi.mock('@/app/(main)/admin/eventos/actions', () => ({ adminDeleteEvent: vi.fn() }))

import { eventNow, formatEventDate, parseEventDate } from '@/lib/event-time'
import { GET as getUpcoming } from '@/app/api/events/upcoming/route'
import { GET as getEvents } from '@/app/api/events/route'
import UserEvents from '@/components/eventos/UserEvents'
import EventsAdminTable from '@/components/admin/events-admin-table'

const ZONES = ['UTC', 'Australia/Brisbane', 'Australia/Sydney', 'America/Bogota']
const PATTERN = 'd/M/yyyy HH:mm'

/** 19:00 as typed by the organizer. */
const event = {
  id: 'event-1',
  title: 'Asado',
  description: 'Comida y música',
  category: 'CULTURAL',
  eventDate: new Date('2027-01-15T19:00:00.000Z'),
  location: 'Brisbane',
  imageUrl: null,
  ticketLink: null,
  ticketPrice: null,
  isHidden: false,
  ranking: 0,
  userId: 'user-1',
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-10T00:00:00.000Z'))
  mocks.prisma.$queryRaw.mockResolvedValue([{ exists: false }])
  mocks.prisma.event.findMany.mockResolvedValue([])
  mocks.prisma.event.count.mockResolvedValue(0)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe.each(ZONES)('event times when the runtime zone is %s', (zone) => {
  beforeEach(() => vi.stubEnv('TZ', zone))

  it('round-trips the time typed on the web and sent by the mobile app', () => {
    for (const typed of ['2027-01-15T19:00', '2027-01-15T19:00:00.000']) {
      const stored = parseEventDate(typed)
      expect(stored.toISOString()).toBe('2027-01-15T19:00:00.000Z')
      expect(formatEventDate(stored, PATTERN)).toBe('15/1/2027 19:00')
    }
  })

  it('keeps a time skipped by daylight saving in Sydney', () => {
    expect(formatEventDate('2027-10-03T02:30:00.000Z', PATTERN)).toBe('3/10/2027 02:30')
  })

  it('keeps an explicit offset and Date values as they are', () => {
    expect(parseEventDate('2027-01-15T19:00:00Z').toISOString()).toBe('2027-01-15T19:00:00.000Z')
    expect(parseEventDate('2027-01-15T19:00:00+10:00').toISOString()).toBe('2027-01-15T09:00:00.000Z')
    expect(parseEventDate(event.eventDate)).toEqual(event.eventDate)
  })

  it('returns an invalid date for invalid input', () => {
    expect(Number.isNaN(parseEventDate('mañana').getTime())).toBe(true)
  })

  it('shows the typed time in the owner list and the admin table', () => {
    render(<UserEvents initialEvents={[event]} />)
    expect(screen.getByText(/15 ene, 2027 · 19:00/)).toBeTruthy()
    cleanup()
    render(<EventsAdminTable events={[{ ...event, user: { name: 'Ana', email: 'ana@example.com' } }]} />)
    expect(screen.getByText(/15 ene, 2027 · 19:00/)).toBeTruthy()
  })
})

describe('eventNow', () => {
  it('is the wall-clock time in Perth', () => {
    vi.setSystemTime(new Date('2027-01-15T11:00:00.000Z'))
    expect(eventNow().toISOString()).toBe('2027-01-15T19:00:00.000Z')
  })
})

describe('listings', () => {
  const requestedFrom = () => mocks.prisma.event.findMany.mock.lastCall?.[0].where.eventDate.gte.toISOString()

  it('GET /api/events/upcoming recomputes the current time on every request', async () => {
    await getUpcoming(new NextRequest('http://localhost/api/events/upcoming'))
    expect(requestedFrom()).toBe('2027-01-10T08:00:00.000Z')
    vi.setSystemTime(new Date('2027-01-12T00:00:00.000Z'))
    await getUpcoming(new NextRequest('http://localhost/api/events/upcoming'))
    expect(requestedFrom()).toBe('2027-01-12T08:00:00.000Z')
  })

  it('GET /api/events lists from the event clock', async () => {
    await getEvents(new NextRequest('http://localhost/api/events'))
    expect(requestedFrom()).toBe('2027-01-10T08:00:00.000Z')
  })
})

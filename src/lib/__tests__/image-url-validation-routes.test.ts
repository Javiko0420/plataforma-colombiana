// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthUserId: vi.fn(),
  getServerSession: vi.fn(),
  getAuthorizedAdminSession: vi.fn(),
  checkRateLimit: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    business: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    event: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}))

vi.mock('@/lib/get-auth-user', () => ({ getAuthUserId: mocks.getAuthUserId }))
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma, default: mocks.prisma }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitHeaders: () => ({}),
}))
vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/admin-auth', () => ({ getAuthorizedAdminSession: mocks.getAuthorizedAdminSession }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))

import { PUT as putUser } from '@/app/api/users/me/route'
import { POST as postEvent } from '@/app/api/events/route'
import { PUT as putEvent } from '@/app/api/events/[id]/route'
import { POST as postBusiness } from '@/app/api/businesses/route'
import { PUT as putBusiness } from '@/app/api/businesses/[id]/route'
import { createEvent, updateEvent } from '@/app/(main)/eventos/actions'
import { adminUpdateEvent } from '@/app/(main)/admin/eventos/actions'
import { IMAGE_URL_ERROR } from '@/lib/cloudinary'

const OWN = 'https://res.cloudinary.com/dflpxec6d/image/upload/v1/x/a.jpg'
const OWN_2 = 'https://res.cloudinary.com/dflpxec6d/image/upload/v1/x/b.jpg'
const FOREIGN = 'https://evil.example/a.jpg'
const GOOGLE = 'https://lh3.googleusercontent.com/a/avatar'

function jsonRequest(url: string, method: string, body: unknown) {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const futureDate = () => new Date(Date.now() + 7 * 86_400_000).toISOString()

const eventBody = (imageUrl: unknown) => ({
  title: 'Asado colombiano',
  description: 'Una tarde de comida y música en el parque.',
  category: 'CULTURAL',
  eventDate: futureDate(),
  location: 'Brisbane',
  imageUrl,
})

const businessBody = (images: unknown[]) => ({
  name: 'Arepas Don Javi',
  description: 'Las mejores arepas de Brisbane, hechas a mano.',
  category: 'GASTRONOMIA',
  email: 'hola@example.com',
  phone: '0412 345 678',
  city: 'Brisbane',
  images,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'dflpxec6d')
  mocks.getAuthUserId.mockResolvedValue('user-1')
  mocks.getServerSession.mockResolvedValue({ user: { id: 'user-1', role: 'USER' } })
  mocks.getAuthorizedAdminSession.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  mocks.checkRateLimit.mockResolvedValue({ success: true, retryAfter: 0, limit: 10, remaining: 9 })
  mocks.prisma.user.update.mockResolvedValue({ id: 'user-1' })
  mocks.prisma.event.create.mockResolvedValue({ id: 'event-1' })
  mocks.prisma.event.update.mockResolvedValue({ id: 'event-1' })
  mocks.prisma.business.create.mockResolvedValue({ id: 'biz-1' })
  mocks.prisma.business.update.mockResolvedValue({ id: 'biz-1' })
})

afterEach(() => vi.unstubAllEnvs())

describe('PUT /api/users/me image', () => {
  const body = (image: string) => ({ name: 'Javier', image })

  it('keeps an existing Google avatar the user did not change', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ image: GOOGLE })
    const res = await putUser(jsonRequest('http://localhost/api/users/me', 'PUT', body(GOOGLE)))
    expect(res.status).toBe(200)
  })

  it('accepts a new avatar uploaded to our Cloudinary', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ image: GOOGLE })
    const res = await putUser(jsonRequest('http://localhost/api/users/me', 'PUT', body(OWN)))
    expect(res.status).toBe(200)
  })

  it('rejects a new foreign avatar without updating the user', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ image: GOOGLE })
    const res = await putUser(jsonRequest('http://localhost/api/users/me', 'PUT', body(FOREIGN)))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(IMAGE_URL_ERROR)
    expect(mocks.prisma.user.update).not.toHaveBeenCalled()
  })
})

describe('POST /api/events imageUrl', () => {
  it('accepts an image from our Cloudinary', async () => {
    const res = await postEvent(jsonRequest('http://localhost/api/events', 'POST', eventBody(OWN)))
    expect(res.status).toBe(201)
  })

  it('rejects a foreign image without creating the event', async () => {
    const res = await postEvent(jsonRequest('http://localhost/api/events', 'POST', eventBody(FOREIGN)))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(IMAGE_URL_ERROR)
    expect(mocks.prisma.event.create).not.toHaveBeenCalled()
  })

  it('rejects a non-string imageUrl', async () => {
    const res = await postEvent(jsonRequest('http://localhost/api/events', 'POST', eventBody(123)))
    expect(res.status).toBe(400)
    expect(mocks.prisma.event.create).not.toHaveBeenCalled()
  })
})

describe('PUT /api/events/[id] imageUrl', () => {
  const params = { params: Promise.resolve({ id: 'event-1' }) }

  beforeEach(() => {
    mocks.prisma.event.findUnique.mockResolvedValue({ id: 'event-1', userId: 'user-1', imageUrl: 'https://old.example/a.jpg' })
  })

  it('keeps the image already stored on the event', async () => {
    const req = jsonRequest('http://localhost/api/events/event-1', 'PUT', { imageUrl: 'https://old.example/a.jpg' })
    expect((await putEvent(req, params)).status).toBe(200)
  })

  it('rejects a new foreign image', async () => {
    const req = jsonRequest('http://localhost/api/events/event-1', 'PUT', { imageUrl: FOREIGN })
    const res = await putEvent(req, params)
    expect(res.status).toBe(400)
    expect(mocks.prisma.event.update).not.toHaveBeenCalled()
  })
})

describe('POST /api/businesses images', () => {
  it('rejects a foreign image without creating the business', async () => {
    const res = await postBusiness(jsonRequest('http://localhost/api/businesses', 'POST', businessBody([OWN, FOREIGN])))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(IMAGE_URL_ERROR)
    expect(mocks.prisma.business.create).not.toHaveBeenCalled()
  })

  it('accepts images from our Cloudinary', async () => {
    const res = await postBusiness(jsonRequest('http://localhost/api/businesses', 'POST', businessBody([OWN])))
    expect(res.status).toBe(201)
  })
})

describe('PUT /api/businesses/[id] images', () => {
  const params = { params: Promise.resolve({ id: 'biz-1' }) }

  beforeEach(() => {
    mocks.prisma.business.findUnique.mockResolvedValue({ ownerId: 'user-1', images: ['https://old.example/a.jpg'] })
  })

  it('accepts existing images plus a new one from our Cloudinary', async () => {
    const req = jsonRequest('http://localhost/api/businesses/biz-1', 'PUT', businessBody(['https://old.example/a.jpg', OWN]))
    expect((await putBusiness(req, params)).status).toBe(200)
  })

  it('rejects a new foreign image', async () => {
    const req = jsonRequest('http://localhost/api/businesses/biz-1', 'PUT', businessBody(['https://old.example/a.jpg', FOREIGN]))
    const res = await putBusiness(req, params)
    expect(res.status).toBe(400)
    expect(mocks.prisma.business.update).not.toHaveBeenCalled()
  })
})

describe('event server actions imageUrl', () => {
  const actionData = (imageUrl: string) => ({
    title: 'Asado colombiano',
    description: 'Una tarde de comida y música en el parque.',
    category: 'CULTURAL',
    eventDate: futureDate(),
    location: 'Brisbane',
    imageUrl,
  })

  it('createEvent rejects a foreign image', async () => {
    const result = await createEvent(actionData(FOREIGN))
    expect(result).toEqual({ success: false, error: IMAGE_URL_ERROR })
    expect(mocks.prisma.event.create).not.toHaveBeenCalled()
  })

  it('createEvent accepts an image from our Cloudinary', async () => {
    expect((await createEvent(actionData(OWN))).success).toBe(true)
  })

  it('updateEvent rejects a new foreign image but accepts the stored one', async () => {
    mocks.prisma.event.findUnique.mockResolvedValue({ id: 'event-1', userId: 'user-1', imageUrl: OWN_2 })
    expect(await updateEvent('event-1', { imageUrl: FOREIGN })).toEqual({ success: false, error: IMAGE_URL_ERROR })
    expect(mocks.prisma.event.update).not.toHaveBeenCalled()
    expect((await updateEvent('event-1', { imageUrl: OWN_2 })).success).toBe(true)
  })

  it('adminUpdateEvent rejects a new foreign image', async () => {
    mocks.prisma.event.findUnique.mockResolvedValue({ id: 'event-1', userId: 'user-2', imageUrl: null })
    expect(await adminUpdateEvent('event-1', { imageUrl: FOREIGN })).toEqual({ success: false, error: IMAGE_URL_ERROR })
    expect(mocks.prisma.event.update).not.toHaveBeenCalled()
  })
})

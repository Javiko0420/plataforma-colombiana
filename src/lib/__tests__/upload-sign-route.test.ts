// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  checkRateLimit: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock('@/lib/get-auth-user', () => ({ getAuthUser: mocks.getAuthUser }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitHeaders: () => ({ 'Retry-After': '60' }),
}))
vi.mock('@/lib/logger', () => ({ logger: { error: mocks.loggerError, warn: vi.fn(), info: vi.fn() } }))

import { POST } from '@/app/api/uploads/sign/route'
import { SIGNED_UPLOAD_PRESET, signUploadParams } from '@/lib/cloudinary'

const SECRET = 'test-secret-value'
const API_KEY = '123456789012345'

function request(body: unknown, raw?: string) {
  return new NextRequest('http://localhost/api/uploads/sign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ?? JSON.stringify(body),
  })
}

function validParams() {
  return {
    timestamp: Math.floor(Date.now() / 1000),
    upload_preset: SIGNED_UPLOAD_PRESET,
    folder: 'businesses',
    source: 'uw',
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('CLOUDINARY_API_SECRET', SECRET)
  vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_API_KEY', API_KEY)
  mocks.getAuthUser.mockResolvedValue({ id: 'user-1', role: 'USER' })
  mocks.checkRateLimit.mockResolvedValue({ success: true, retryAfter: 0, limit: 30, remaining: 29 })
})

afterEach(() => vi.unstubAllEnvs())

describe('POST /api/uploads/sign', () => {
  it('returns 401 without an authenticated user and does not consume rate limit', async () => {
    mocks.getAuthUser.mockResolvedValue(null)
    const res = await POST(request({ paramsToSign: validParams() }))
    expect(res.status).toBe(401)
    expect(mocks.checkRateLimit).not.toHaveBeenCalled()
  })

  it('rate limits per user with the upload limiter', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, retryAfter: 60, limit: 30, remaining: 0 })
    const res = await POST(request({ paramsToSign: validParams() }))
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('upload', 'upload:user-1')
  })

  it('returns 400 for a malformed JSON body', async () => {
    const res = await POST(request(undefined, '{not json'))
    expect(res.status).toBe(400)
  })

  it('returns 400 when paramsToSign contains a non-allowlisted key', async () => {
    const res = await POST(request({ paramsToSign: { ...validParams(), public_id: 'someone-else' } }))
    expect(res.status).toBe(400)
  })

  it('returns 400 when paramsToSign is missing', async () => {
    const res = await POST(request({}))
    expect(res.status).toBe(400)
  })

  it('returns 503 without leaking configuration when the secret is missing', async () => {
    vi.stubEnv('CLOUDINARY_API_SECRET', '')
    const res = await POST(request({ paramsToSign: validParams() }))
    expect(res.status).toBe(503)
    expect(JSON.stringify(await res.json())).not.toContain(API_KEY)
  })

  it('returns 503 when the API key is missing', async () => {
    vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_API_KEY', '')
    const res = await POST(request({ paramsToSign: validParams() }))
    expect(res.status).toBe(503)
  })

  it('signs the validated parameters and returns the public API key', async () => {
    const params = validParams()
    const res = await POST(request({ paramsToSign: params }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ signature: signUploadParams(params, SECRET), apiKey: API_KEY })
  })

  it('never logs the secret', async () => {
    vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_API_KEY', '')
    await POST(request({ paramsToSign: validParams() }))
    await POST(request({ paramsToSign: { ...validParams(), eager: 'x' } }))
    expect(JSON.stringify(mocks.loggerError.mock.calls)).not.toContain(SECRET)
  })
})

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SIGNED_UPLOAD_PRESET,
  areImageUrlsAllowed,
  isOptionalImageUrlAllowed,
  isOwnCloudinaryUrl,
  signUploadParams,
  validateParamsToSign,
} from '@/lib/cloudinary'

const NOW = 1_800_000_000

describe('signUploadParams (official Cloudinary vectors)', () => {
  it('signs a timestamp-only payload', () => {
    expect(signUploadParams({ timestamp: 1315060510 }, 'abcd')).toBe(
      'a21ad0f63beb4de2e5575204b79ab90bffb02c10',
    )
  })

  it('sorts parameters alphabetically regardless of input order', () => {
    const params = {
      timestamp: 1315060510,
      public_id: 'sample_image',
      eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
    }
    expect(signUploadParams(params, 'abcd')).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e')
  })
})

describe('validateParamsToSign', () => {
  const valid = { timestamp: NOW, upload_preset: SIGNED_UPLOAD_PRESET, folder: 'events', source: 'uw' }

  it('uses the signed preset name from the design', () => {
    expect(SIGNED_UPLOAD_PRESET).toBe('latinterritory_signed')
  })

  it('accepts the parameters the upload widget sends', () => {
    expect(validateParamsToSign(valid, NOW)).toEqual({ ok: true, params: valid })
  })

  it('accepts a numeric string timestamp and normalizes it to a number', () => {
    const result = validateParamsToSign({ ...valid, timestamp: String(NOW) }, NOW)
    expect(result).toEqual({ ok: true, params: valid })
  })

  it('accepts a payload without folder or source', () => {
    const minimal = { timestamp: NOW, upload_preset: SIGNED_UPLOAD_PRESET }
    expect(validateParamsToSign(minimal, NOW)).toEqual({ ok: true, params: minimal })
  })

  it.each(['public_id', 'overwrite', 'eager', 'invalidate', 'notification_url'])(
    'rejects the non-allowlisted key %s',
    (key) => {
      expect(validateParamsToSign({ ...valid, [key]: 'x' }, NOW).ok).toBe(false)
    },
  )

  it('rejects the old unsigned preset or any other preset', () => {
    expect(validateParamsToSign({ ...valid, upload_preset: 'latinterritory_uploads' }, NOW).ok).toBe(false)
  })

  it('rejects a missing preset', () => {
    const rest: Record<string, unknown> = { ...valid }
    delete rest.upload_preset
    expect(validateParamsToSign(rest, NOW).ok).toBe(false)
  })

  it('rejects folders outside the allowlist, including nested paths', () => {
    expect(validateParamsToSign({ ...valid, folder: 'other' }, NOW).ok).toBe(false)
    expect(validateParamsToSign({ ...valid, folder: 'events/../avatars' }, NOW).ok).toBe(false)
  })

  it('rejects a source other than the widget', () => {
    expect(validateParamsToSign({ ...valid, source: 'api' }, NOW).ok).toBe(false)
  })

  it('rejects a missing or non-integer timestamp', () => {
    const rest: Record<string, unknown> = { ...valid }
    delete rest.timestamp
    expect(validateParamsToSign(rest, NOW).ok).toBe(false)
    expect(validateParamsToSign({ ...valid, timestamp: 'abc' }, NOW).ok).toBe(false)
    expect(validateParamsToSign({ ...valid, timestamp: NOW + 0.5 }, NOW).ok).toBe(false)
  })

  it('accepts timestamps up to 600 seconds old and rejects 601', () => {
    expect(validateParamsToSign({ ...valid, timestamp: NOW - 600 }, NOW).ok).toBe(true)
    expect(validateParamsToSign({ ...valid, timestamp: NOW - 601 }, NOW).ok).toBe(false)
  })

  it('tolerates 30 seconds of client clock drift ahead and rejects 31', () => {
    expect(validateParamsToSign({ ...valid, timestamp: NOW + 30 }, NOW).ok).toBe(true)
    expect(validateParamsToSign({ ...valid, timestamp: NOW + 31 }, NOW).ok).toBe(false)
  })

  it('rejects non-object inputs', () => {
    for (const input of [null, undefined, 'x', 42, [valid]]) {
      expect(validateParamsToSign(input, NOW).ok).toBe(false)
    }
  })

  it('rejects non-string values for string parameters', () => {
    expect(validateParamsToSign({ ...valid, folder: ['events'] }, NOW).ok).toBe(false)
  })
})

describe('isOwnCloudinaryUrl', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'dflpxec6d'))
  afterEach(() => vi.unstubAllEnvs())

  it('accepts an https upload URL from our cloud', () => {
    expect(isOwnCloudinaryUrl('https://res.cloudinary.com/dflpxec6d/image/upload/v1/avatars/a.jpg')).toBe(true)
  })

  it.each([
    ['another account', 'https://res.cloudinary.com/otra-cuenta/image/upload/v1/a.jpg'],
    ['plain http', 'http://res.cloudinary.com/dflpxec6d/image/upload/v1/a.jpg'],
    ['another host', 'https://evil.example/dflpxec6d/image/upload/v1/a.jpg'],
    ['a look-alike host', 'https://res.cloudinary.com.evil.com/dflpxec6d/image/upload/v1/a.jpg'],
    ['a cloud name prefix', 'https://res.cloudinary.com/dflpxec6dX/image/upload/v1/a.jpg'],
    ['a non-upload path', 'https://res.cloudinary.com/dflpxec6d/image/fetch/https://evil.example/a.jpg'],
    ['not a URL', 'not a url'],
  ])('rejects %s', (_label, url) => {
    expect(isOwnCloudinaryUrl(url)).toBe(false)
  })

  it('rejects non-string values', () => {
    expect(isOwnCloudinaryUrl(123)).toBe(false)
    expect(isOwnCloudinaryUrl(null)).toBe(false)
  })

  it('rejects everything when the cloud name is not configured', () => {
    vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
    expect(isOwnCloudinaryUrl('https://res.cloudinary.com/dflpxec6d/image/upload/v1/a.jpg')).toBe(false)
  })
})

describe('areImageUrlsAllowed', () => {
  const own = 'https://res.cloudinary.com/dflpxec6d/image/upload/v1/businesses/a.jpg'
  const google = 'https://lh3.googleusercontent.com/a/avatar'

  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'dflpxec6d'))
  afterEach(() => vi.unstubAllEnvs())

  it('allows new URLs from our cloud', () => {
    expect(areImageUrlsAllowed([own], [])).toBe(true)
  })

  it('allows keeping a foreign URL that was already stored', () => {
    expect(areImageUrlsAllowed([google, own], [google, null])).toBe(true)
  })

  it('rejects a new foreign URL', () => {
    expect(areImageUrlsAllowed([own, google], [own])).toBe(false)
  })

  it('rejects non-string candidates', () => {
    expect(areImageUrlsAllowed([123], [])).toBe(false)
    expect(areImageUrlsAllowed([{ url: own }], [])).toBe(false)
  })

  it('allows an empty list', () => {
    expect(areImageUrlsAllowed([], [])).toBe(true)
  })
})

describe('isOptionalImageUrlAllowed', () => {
  const own = 'https://res.cloudinary.com/dflpxec6d/image/upload/v1/events/a.jpg'

  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'dflpxec6d'))
  afterEach(() => vi.unstubAllEnvs())

  it('allows leaving the field untouched or clearing it', () => {
    expect(isOptionalImageUrlAllowed(undefined, [])).toBe(true)
    expect(isOptionalImageUrlAllowed(null, [])).toBe(true)
    expect(isOptionalImageUrlAllowed('', [])).toBe(true)
  })

  it('applies the same rule as areImageUrlsAllowed to any other value', () => {
    expect(isOptionalImageUrlAllowed(own, [])).toBe(true)
    expect(isOptionalImageUrlAllowed('https://evil.example/a.jpg', [])).toBe(false)
    expect(isOptionalImageUrlAllowed('https://old.example/a.jpg', ['https://old.example/a.jpg'])).toBe(true)
    expect(isOptionalImageUrlAllowed(123, [])).toBe(false)
  })
})

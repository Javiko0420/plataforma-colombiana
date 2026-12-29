/**
 * Server-side Cloudinary helpers: upload signing and image URL validation.
 *
 * Signing follows Cloudinary's documented algorithm
 * (https://cloudinary.com/documentation/authentication_signatures):
 * sorted `key=value` pairs joined by `&`, the API secret appended, SHA-1 hex.
 *
 * Only an allowlist of parameters is ever signed. A generic signer would let
 * any signed-in user sign `public_id`/`overwrite` (replace other people's
 * images) or `eager` (expensive transformations).
 */

import { createHash } from 'node:crypto'
import { SIGNED_UPLOAD_PRESET, UPLOAD_FOLDERS } from '@/lib/cloudinary-config'

export { SIGNED_UPLOAD_PRESET, UPLOAD_FOLDERS, UPLOAD_SIGNATURE_ENDPOINT } from '@/lib/cloudinary-config'
export type { UploadFolder } from '@/lib/cloudinary-config'

export const IMAGE_URL_ERROR = 'La imagen debe subirse desde la aplicación'

/** Oldest timestamp we sign, relative to the server clock. */
const MAX_TIMESTAMP_AGE_SECONDS = 600

/**
 * Tolerance for client clocks running ahead. Kept short because Cloudinary
 * counts signature validity from the timestamp: a future one extends it.
 */
const MAX_TIMESTAMP_FUTURE_SECONDS = 30

const ALLOWED_KEYS = new Set(['timestamp', 'upload_preset', 'folder', 'source'])

export type UploadParams = Record<string, string | number>

export type ParamsValidation =
  | { ok: true; params: UploadParams }
  | { ok: false; error: string }

export function signUploadParams(params: UploadParams, secret: string): string {
  const serialized = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&')
  return createHash('sha1').update(serialized + secret).digest('hex')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseTimestamp(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof parsed === 'number' && Number.isInteger(parsed) ? parsed : null
}

export function validateParamsToSign(input: unknown, nowSeconds: number): ParamsValidation {
  if (!isPlainObject(input)) return { ok: false, error: 'paramsToSign must be an object' }

  for (const key of Object.keys(input)) {
    if (!ALLOWED_KEYS.has(key)) return { ok: false, error: `Parameter not allowed: ${key}` }
  }

  const timestamp = parseTimestamp(input.timestamp)
  if (timestamp === null) return { ok: false, error: 'Invalid timestamp' }
  const ageSeconds = nowSeconds - timestamp
  if (ageSeconds > MAX_TIMESTAMP_AGE_SECONDS || ageSeconds < -MAX_TIMESTAMP_FUTURE_SECONDS) {
    return { ok: false, error: 'Timestamp out of range' }
  }

  if (input.upload_preset !== SIGNED_UPLOAD_PRESET) return { ok: false, error: 'Invalid upload preset' }

  const params: UploadParams = { timestamp, upload_preset: SIGNED_UPLOAD_PRESET }

  if (input.folder !== undefined) {
    if (typeof input.folder !== 'string' || !(UPLOAD_FOLDERS as readonly string[]).includes(input.folder)) {
      return { ok: false, error: 'Invalid folder' }
    }
    params.folder = input.folder
  }

  if (input.source !== undefined) {
    if (input.source !== 'uw') return { ok: false, error: 'Invalid source' }
    params.source = input.source
  }

  return { ok: true, params }
}

/** True only for https delivery URLs of uploads in our own Cloudinary account. */
export function isOwnCloudinaryUrl(url: unknown): boolean {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  if (typeof url !== 'string' || !cloudName) return false

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }

  return (
    parsed.protocol === 'https:' &&
    parsed.hostname === 'res.cloudinary.com' &&
    parsed.pathname.startsWith(`/${cloudName}/image/upload/`)
  )
}

/**
 * Every candidate must be a string that is either one of our uploads or a
 * value already stored on the same record (e.g. a Google avatar), so nobody
 * is blocked from saving a record they did not change.
 */
export function areImageUrlsAllowed(
  candidates: readonly unknown[],
  existing: readonly (string | null | undefined)[],
): boolean {
  return candidates.every(
    (candidate) =>
      typeof candidate === 'string' && (isOwnCloudinaryUrl(candidate) || existing.includes(candidate)),
  )
}

/**
 * Single optional image field (event image, avatar): `undefined` leaves it
 * untouched and `null`/`''` clears it; any other value must pass
 * `areImageUrlsAllowed`.
 */
export function isOptionalImageUrlAllowed(
  value: unknown,
  existing: readonly (string | null | undefined)[],
): boolean {
  if (value === undefined || value === null || value === '') return true
  return areImageUrlsAllowed([value], existing)
}

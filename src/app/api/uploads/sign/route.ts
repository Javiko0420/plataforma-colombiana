import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/get-auth-user'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { signUploadParams, validateParamsToSign } from '@/lib/cloudinary'
import { logger } from '@/lib/logger'

/**
 * POST /api/uploads/sign
 *
 * Signs a Cloudinary upload for an authenticated, active account (web session
 * cookie or mobile Bearer JWT). Used by `CldUploadWidget`'s
 * `signatureEndpoint` and by the mobile app before a direct upload.
 *
 * Body:     { paramsToSign: { timestamp, upload_preset, folder?, source? } }
 * Response: 200 { signature, apiKey } | 400 | 401 | 429 | 503
 */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const limit = await checkRateLimit('upload', `upload:${user.id}`)
  if (!limit.success) {
    return NextResponse.json(
      { error: 'Has subido demasiadas imágenes. Inténtalo más tarde.' },
      { status: 429, headers: rateLimitHeaders(limit) },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const paramsToSign =
    typeof body === 'object' && body !== null ? (body as { paramsToSign?: unknown }).paramsToSign : undefined
  const validation = validateParamsToSign(paramsToSign, Math.floor(Date.now() / 1000))
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  const secret = process.env.CLOUDINARY_API_SECRET
  const apiKey = process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY
  if (!secret || !apiKey) {
    logger.error('Cloudinary signing is not configured', {
      hasSecret: Boolean(secret),
      hasApiKey: Boolean(apiKey),
    })
    return NextResponse.json({ error: 'Uploads are temporarily unavailable' }, { status: 503 })
  }

  return NextResponse.json({ signature: signUploadParams(validation.params, secret), apiKey })
}

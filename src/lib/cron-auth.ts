import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value: string): Buffer => createHash('sha256').update(value).digest()

/**
 * Whether a request carries the `Authorization: Bearer <CRON_SECRET>` header
 * that Vercel sends to cron jobs. Refuses everything when the secret is not
 * configured, so a missing variable never leaves these routes open.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get('authorization')
  if (!secret || !authorization) return false
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))
}

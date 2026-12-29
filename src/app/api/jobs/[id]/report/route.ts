import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getAuthUser } from '@/lib/get-auth-user'
import { logger } from '@/lib/logger'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { validateReportInput } from '@/lib/validations'

/**
 * POST /api/jobs/[id]/report
 *
 * Stores one report per user and job offer, for moderators to review. Reports
 * never hide an offer on their own: a couple of accounts could otherwise take
 * down a competitor's listing.
 *
 * Body:     { reason: ReportReason, details?: string }
 * Response: 201 { success: true } | 400 | 401 | 403 | 404 | 409 | 429 | 500
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await getAuthUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Inicia sesión para reportar esta oferta.' }, { status: 401 })
    }

    const limit = await checkRateLimit('report', `report:${user.id}`)
    if (!limit.success) {
      return NextResponse.json(
        { error: 'Has enviado demasiados reportes. Inténtalo más tarde.' },
        { status: 429, headers: rateLimitHeaders(limit) },
      )
    }

    const validation = validateReportInput(await request.json().catch(() => null))
    if (!validation.success) {
      return NextResponse.json({ error: 'Revisa el motivo y los detalles del reporte.' }, { status: 400 })
    }

    const { id: jobOfferId } = await params
    const job = await prisma.jobOffer.findFirst({
      where: { id: jobOfferId, deletedAt: null, expiresAt: { gt: new Date() } },
      select: { userId: true },
    })
    if (!job) {
      return NextResponse.json({ error: 'Esta oferta ya no está disponible.' }, { status: 404 })
    }
    if (job.userId === user.id) {
      return NextResponse.json({ error: 'No puedes reportar tu propia oferta.' }, { status: 403 })
    }

    const { reason, details } = validation.data
    await prisma.$transaction([
      prisma.report.create({
        data: { reason, details: details || null, reporterId: user.id, jobOfferId },
      }),
      prisma.jobOffer.update({
        where: { id: jobOfferId },
        data: { reportCount: { increment: 1 } },
      }),
    ])

    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    // The unique index on (jobOfferId, reporterId) also covers simultaneous requests.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'Ya reportaste esta oferta.' }, { status: 409 })
    }
    logger.error('Error reporting job offer', { error })
    return NextResponse.json({ error: 'No pudimos enviar tu reporte. Intenta nuevamente.' }, { status: 500 })
  }
}

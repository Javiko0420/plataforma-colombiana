'use server'

import { getAuthorizedAdminSession } from '@/lib/admin-auth'
import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'

/** Verifica que el usuario tenga rol ADMIN o MODERATOR */
async function verifyAdmin() {
  const session = await getAuthorizedAdminSession()

  if (
    !session ||
    (session.user.role !== 'ADMIN' && session.user.role !== 'MODERATOR')
  ) {
    throw new Error('Acceso denegado: No tienes privilegios de administrador.')
  }

  return session
}

/**
 * Lista las ofertas activas y las retiradas por su autor que aún tienen reportes
 * pendientes (retirar un anuncio no debe ocultarlo a moderación). Las más
 * reportadas van primero.
 */
export async function getAdminJobOffers() {
  await verifyAdmin()

  try {
    const jobs = await prisma.jobOffer.findMany({
      where: {
        OR: [{ deletedAt: null }, { reports: { some: { status: 'PENDING' } } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        reports: {
          where: { status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            reason: true,
            details: true,
            createdAt: true,
            reporter: { select: { name: true, email: true } },
          },
        },
      },
    })

    jobs.sort((a, b) => b.reports.length - a.reports.length)
    return { success: true, data: jobs }
  } catch (error) {
    console.error('Error fetching admin jobs:', error)
    return {
      success: false,
      error: 'Fallo al obtener las ofertas de empleo.',
    }
  }
}

/**
 * Soft-delete de una oferta (conserva registro para auditoría) y resolución de
 * sus reportes. Si el autor ya la retiró, se conserva la fecha original.
 */
export async function adminDeleteJobOffer(jobId: string) {
  const session = await verifyAdmin()

  try {
    const previous = await prisma.jobOffer.findUnique({
      where: { id: jobId },
      select: { title: true, deletedAt: true },
    })

    const deletedAt = previous?.deletedAt ?? new Date()

    await prisma.$transaction([
      prisma.jobOffer.update({
        where: { id: jobId },
        data: { deletedAt },
      }),
      prisma.report.updateMany({
        where: { jobOfferId: jobId, status: 'PENDING' },
        data: { status: 'RESOLVED', reviewedBy: session.user.id },
      }),
      prisma.auditLog.create({
        data: {
          action: 'JOB_OFFER_DELETE',
          resource: 'JobOffer',
          resourceId: jobId,
          userId: session.user.id,
          oldValues: { deletedAt: previous?.deletedAt },
          newValues: { deletedAt: deletedAt.toISOString() },
        },
      }),
    ])

    revalidatePath('/admin/empleos')
    return { success: true }
  } catch (error) {
    console.error('Error deleting job:', error)
    return { success: false, error: 'No se pudo eliminar la oferta.' }
  }
}

/** Descarta los reportes pendientes de una oferta */
export async function clearJobReports(jobId: string) {
  const session = await verifyAdmin()

  try {
    const pendingReports = await prisma.report.count({
      where: { jobOfferId: jobId, status: 'PENDING' },
    })

    await prisma.$transaction([
      prisma.report.updateMany({
        where: { jobOfferId: jobId, status: 'PENDING' },
        data: { status: 'DISMISSED', reviewedBy: session.user.id },
      }),
      prisma.auditLog.create({
        data: {
          action: 'JOB_OFFER_REPORTS_CLEARED',
          resource: 'JobOffer',
          resourceId: jobId,
          userId: session.user.id,
          oldValues: { pendingReports },
          newValues: { pendingReports: 0 },
        },
      }),
    ])

    revalidatePath('/admin/empleos')
    return { success: true }
  } catch (error) {
    console.error('Error clearing reports:', error)
    return { success: false, error: 'No se pudieron limpiar los reportes.' }
  }
}

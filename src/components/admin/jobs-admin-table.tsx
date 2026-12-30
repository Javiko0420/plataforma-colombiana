'use client'

import { useState } from 'react'
import {
  adminDeleteJobOffer,
  clearJobReports,
} from '@/app/(main)/admin/empleos/actions'
import { JOB_CATEGORIES, categoryLabel } from '@/lib/constants/categories'
import { useDialog } from '@/components/providers/dialog-provider'
import {
  Trash2,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Edit,
} from 'lucide-react'
import Link from 'next/link'

const REASON_LABELS: Record<string, string> = {
  SPAM: 'Spam o publicidad',
  HARASSMENT: 'Acoso',
  HATE_SPEECH: 'Discurso de odio',
  INAPPROPRIATE_CONTENT: 'Contenido inapropiado',
  MISINFORMATION: 'Posible estafa o información falsa',
  OTHER: 'Otro motivo',
}

type AdminJobOffer = {
  id: string
  title: string
  category: string
  createdAt: Date
  deletedAt: Date | null
  description: string
  location: string
  hourlyRate: number
  email: string | null
  phone: string | null
  externalLink: string | null
  user: {
    name: string | null
    email: string | null
  }
  reports: {
    id: string
    reason: string
    details: string | null
    createdAt: Date
    reporter: { name: string | null; email: string | null }
  }[]
}

export default function JobsAdminTable({ jobs }: { jobs: AdminJobOffer[] }) {
  const { confirm, notify } = useDialog()
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null)

  const handleDelete = async ({ id: jobId, title, deletedAt }: AdminJobOffer) => {
    const confirmed = await confirm(
      deletedAt === null
        ? {
            title: `¿Eliminar la oferta "${title}"?`,
            description: 'El anuncio se retirará de inmediato.',
            confirmLabel: 'Eliminar oferta',
            tone: 'danger',
          }
        : {
            title: `¿Confirmar los reportes de "${title}"?`,
            description: 'El autor ya retiró el anuncio. Los reportes quedarán como resueltos.',
            confirmLabel: 'Confirmar abuso',
            tone: 'danger',
          },
    )
    if (!confirmed) return
    setLoadingActionId(`delete-${jobId}`)
    const res = await adminDeleteJobOffer(jobId)
    if (res?.error) await notify({ title: 'No se pudo completar la acción', description: res.error })
    setLoadingActionId(null)
  }

  const handleClearReports = async (jobId: string) => {
    const confirmed = await confirm({
      title: '¿Descartar los reportes de esta oferta?',
      description: 'Se considerarán infundados.',
      confirmLabel: 'Descartar reportes',
    })
    if (!confirmed) return
    setLoadingActionId(`clear-${jobId}`)
    const res = await clearJobReports(jobId)
    if (res?.error) await notify({ title: 'No se pudo completar la acción', description: res.error })
    setLoadingActionId(null)
  }

  if (jobs.length === 0) {
    return (
      <div className="lh-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <p style={{ color: 'var(--lh-fg2)', margin: 0 }}>No hay ofertas de empleo activas en el sistema.</p>
      </div>
    )
  }

  return (
    <div className="lh-card" style={{ overflow: 'hidden', padding: 0 }}>
      <div style={{ overflowX: 'auto' }}>
        <table className="lh-table">
          <thead>
            <tr>
              <th>Oferta</th>
              <th>Anunciante</th>
              <th>Fecha</th>
              <th style={{ textAlign: 'center' }}>Reportes</th>
              <th style={{ textAlign: 'right' }}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="line-clamp-1" style={{ fontWeight: 600, color: 'var(--lh-fg)', maxWidth: 200 }}>{job.title}</span>
                    {job.deletedAt === null ? (
                      <Link href={`/empleos/${job.id}`} target="_blank" style={{ color: 'var(--lh-accent)', display: 'inline-flex' }}>
                        <ExternalLink size={15} />
                      </Link>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--lh-fg3)' }}>Retirada</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--lh-fg3)' }}>{categoryLabel(JOB_CATEGORIES, job.category)}</div>
                  {job.reports.length > 0 && (
                    <details style={{ marginTop: 6, fontSize: 12.5, color: 'var(--lh-fg2)' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--lh-terra)', fontWeight: 600 }}>Ver motivos y anuncio</summary>
                      <ul style={{ margin: '6px 0 0', paddingLeft: 16, listStyle: 'disc', maxWidth: 340, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                        {job.reports.map((report) => (
                          <li key={report.id} style={{ marginBottom: 6 }}>
                            <strong>{REASON_LABELS[report.reason] ?? report.reason}</strong>
                            {report.details && <> — {report.details}</>}
                            <div style={{ color: 'var(--lh-fg3)' }}>
                              {report.reporter.name || report.reporter.email || 'Sin nombre'} · {new Date(report.createdAt).toLocaleDateString('es-ES')}
                            </div>
                          </li>
                        ))}
                      </ul>
                      {/* The public page is gone for withdrawn or expired offers. */}
                      <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: 'var(--lh-surface2)', maxWidth: 340, maxHeight: 220, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        <div>{job.location} · {job.hourlyRate.toFixed(2)} AUD/hora</div>
                        <div>{[job.email, job.phone, job.externalLink].filter(Boolean).join(' · ')}</div>
                        <div style={{ marginTop: 6 }}>{job.description}</div>
                      </div>
                    </details>
                  )}
                </td>
                <td>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--lh-fg)' }}>{job.user.name || 'Sin nombre'}</div>
                  <div style={{ fontSize: 12, color: 'var(--lh-fg3)' }}>{job.user.email}</div>
                </td>
                <td style={{ color: 'var(--lh-fg3)' }}>{new Date(job.createdAt).toLocaleDateString('es-ES')}</td>
                <td style={{ textAlign: 'center' }}>
                  {job.reports.length > 0 ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 9px', borderRadius: 99, background: 'color-mix(in oklch, var(--lh-terra) 14%, transparent)', color: 'var(--lh-terra)', fontSize: 12, fontWeight: 600 }}>
                      <AlertTriangle size={13} /> {job.reports.length}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--lh-fg3)', fontSize: 14 }}>0</span>
                  )}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 8, justifyContent: 'flex-end' }}>
                    {job.deletedAt === null && (
                      <Link href={`/empleos/editar/${job.id}`} className="lh-btn lh-btn--sm lh-btn--secondary" title="Editar oferta">
                        <Edit size={15} /> Editar
                      </Link>
                    )}
                    {job.reports.length > 0 && (
                      <button type="button" onClick={() => handleClearReports(job.id)} disabled={loadingActionId !== null} className="lh-btn lh-btn--sm lh-btn--secondary" style={{ opacity: loadingActionId !== null ? 0.6 : 1 }}>
                        <ShieldCheck size={15} /> {loadingActionId === `clear-${job.id}` ? 'Limpiando…' : 'Limpiar'}
                      </button>
                    )}
                    <button type="button" onClick={() => handleDelete(job)} disabled={loadingActionId !== null} className="lh-btn lh-btn--sm" style={{ background: 'var(--lh-terra)', color: '#fff', opacity: loadingActionId !== null ? 0.6 : 1 }}>
                      <Trash2 size={15} /> {loadingActionId === `delete-${job.id}` ? 'Guardando…' : job.deletedAt === null ? 'Eliminar' : 'Confirmar abuso'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { AccessibleModal } from '@/components/ui/accessible-modal'
import { Button } from '@/components/lh/Button'
import { useTranslations } from '@/components/providers/language-provider'

const REPORT_REASONS = [
  'SPAM',
  'HARASSMENT',
  'HATE_SPEECH',
  'INAPPROPRIATE_CONTENT',
  'MISINFORMATION',
  'OTHER',
] as const

/** Statuses of /api/jobs/[id]/report that have their own message. */
const JOB_ERROR_STATUSES = [401, 403, 404, 409, 429]

interface ReportModalProps {
  isOpen: boolean
  onClose: () => void
  targetId: string
  targetType: 'business' | 'review' | 'post' | 'comment' | 'job'
  /** Called after the report is stored and the modal closes. */
  onSuccess?: () => void
}

export function ReportModal({
  isOpen,
  onClose,
  targetId,
  targetType,
  onSuccess,
}: ReportModalProps) {
  const [reason, setReason] = useState<string>('')
  const [details, setDetails] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isJob = targetType === 'job'
  const { t } = useTranslations()
  const reasons = REPORT_REASONS.map((value) => ({
    value,
    label: t(isJob && value === 'MISINFORMATION' ? 'report.reason.MISINFORMATION.job' : `report.reason.${value}`),
  }))

  const handleSubmit = async () => {
    if (!reason) return

    setIsSubmitting(true)
    setError(null)

    try {
      const endpointMap: Record<string, string> = {
        business: `/api/businesses/${targetId}/report`,
        review: `/api/reviews/${targetId}/report`,
        post: `/api/posts/${targetId}/report`,
        comment: `/api/comments/${targetId}/report`,
        job: `/api/jobs/${targetId}/report`,
      }

      const res = await fetch(endpointMap[targetType], {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, details: details.trim() || undefined }),
      })

      if (!res.ok) {
        if (isJob) {
          setError(t(JOB_ERROR_STATUSES.includes(res.status) ? `report.error.${res.status}` : 'report.error.generic'))
          return
        }
        if (res.status === 409) {
          setError(t('report.error.duplicate'))
          return
        }
        throw new Error('Error al enviar reporte')
      }

      setReason('')
      setDetails('')
      onClose()
      onSuccess?.()
    } catch {
      setError(t('report.error.generic'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    setReason('')
    setDetails('')
    setError(null)
    onClose()
  }

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={handleClose}
      title={t(isJob ? 'report.title.job' : 'report.title')}
      description={t(isJob ? 'report.description.job' : 'report.description')}
      size="sm"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label className="lh-label">{t('report.question')}</label>
          <div style={{ display: 'grid', gap: 8 }}>
            {reasons.map((r) => {
              const active = reason === r.value
              return (
                <div
                  key={r.value}
                  onClick={() => setReason(r.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setReason(r.value)
                    }
                  }}
                  role="radio"
                  aria-checked={active}
                  tabIndex={0}
                  style={{
                    padding: '11px 14px', borderRadius: 12, cursor: 'pointer', fontSize: 14,
                    border: '1px solid', transition: 'background .18s, border-color .18s, color .18s',
                    borderColor: active ? 'var(--lh-accent)' : 'var(--lh-border)',
                    background: active ? 'color-mix(in oklch, var(--lh-accent) 10%, transparent)' : 'var(--lh-surface)',
                    color: active ? 'var(--lh-accent)' : 'var(--lh-fg2)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {r.label}
                </div>
              )
            })}
          </div>
        </div>

        {(reason === 'OTHER' || (isJob && reason)) && (
          <div>
            <label htmlFor="report-details" className="lh-label">{t(isJob ? 'report.details.job' : 'report.details')}</label>
            <textarea
              id="report-details"
              className="lh-input"
              style={{ resize: 'none' }}
              placeholder={t('report.details.placeholder')}
              rows={3}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
            <p style={{ fontSize: 12.5, marginTop: 6, color: 'var(--lh-fg3)' }}>{500 - details.length} {t('report.details.remaining')}</p>
          </div>
        )}

        {error && (
          <div style={{ padding: '12px 14px', borderRadius: 12, fontSize: 14, background: 'color-mix(in oklch, var(--lh-terra) 10%, var(--lh-surface))', border: '1px solid color-mix(in oklch, var(--lh-terra) 30%, transparent)', color: 'var(--lh-terra)' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 16, borderTop: '1px solid var(--lh-border2)' }}>
          <Button type="button" onClick={handleClose} disabled={isSubmitting} variant="secondary" size="sm">
            {t('dialog.cancel')}
          </Button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!reason || isSubmitting}
            className="lh-btn lh-btn--sm"
            style={{ background: 'var(--lh-terra)', color: '#fff', opacity: (!reason || isSubmitting) ? 0.5 : 1 }}
          >
            {t(isSubmitting ? 'report.submitting' : 'report.submit')}
          </button>
        </div>
      </div>
    </AccessibleModal>
  )
}

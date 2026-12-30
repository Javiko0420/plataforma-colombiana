'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import { AccessibleModal } from '@/components/ui/accessible-modal'
import { useTranslations } from '@/components/providers/language-provider'

interface ConfirmOptions {
  title: string
  description?: string
  confirmLabel?: string
  /** `danger` is for destructive actions: warning style, focus starts on Cancel. */
  tone?: 'default' | 'danger'
}

interface NotifyOptions {
  title: string
  description?: string
  tone?: 'success' | 'error' | 'warning'
}

interface DialogContextValue {
  /** Resolves to true only if the user presses the confirm button. */
  confirm: (options: ConfirmOptions) => Promise<boolean>
  /** Resolves when the user dismisses the message. */
  notify: (options: NotifyOptions) => Promise<void>
}

type DialogRequest = Omit<DialogState, 'id'>

type DialogTone = NonNullable<ConfirmOptions['tone'] | NotifyOptions['tone']>

interface DialogState {
  id: number
  kind: 'confirm' | 'notify'
  title: string
  description?: string
  confirmLabel?: string
  tone: DialogTone
}

const DialogContext = createContext<DialogContextValue | undefined>(undefined)

const TONES: Record<DialogTone, { icon: typeof AlertTriangle; color: string }> = {
  default: { icon: HelpCircle, color: 'var(--lh-accent)' },
  danger: { icon: AlertTriangle, color: 'var(--lh-terra)' },
  success: { icon: CheckCircle2, color: 'var(--lh-green)' },
  error: { icon: XCircle, color: 'var(--lh-terra)' },
  warning: { icon: AlertTriangle, color: 'var(--lh-warm)' },
}

function ToneIcon({ tone }: { tone: DialogTone }) {
  const { icon: Icon, color } = TONES[tone]
  return (
    <span
      aria-hidden="true"
      style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color, background: `color-mix(in oklch, ${color} 14%, transparent)` }}
    >
      <Icon size={20} />
    </span>
  )
}

/** Site-styled replacement for window.confirm and window.alert. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslations()
  const [isOpen, setIsOpen] = useState(false)
  // Kept after closing so the content stays visible during the exit transition.
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const nextIdRef = useRef(0)
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolveRef.current
    if (!resolve) return
    resolveRef.current = null
    setIsOpen(false)
    resolve(confirmed)
  }, [])

  const open = useCallback((next: DialogRequest) => {
    // A dialog replaced by another one counts as dismissed.
    resolveRef.current?.(false)
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
      nextIdRef.current += 1
      setDialog({ ...next, id: nextIdRef.current })
      setIsOpen(true)
    })
  }, [])

  const value = useMemo<DialogContextValue>(
    () => ({
      confirm: (options) => open({ kind: 'confirm', ...options, tone: options.tone ?? 'default' }),
      notify: async (options) => {
        await open({ kind: 'notify', ...options, tone: options.tone ?? 'error' })
      },
    }),
    [open],
  )

  const dismiss = useCallback(() => settle(false), [settle])
  const isDanger = dialog?.tone === 'danger'

  return (
    <DialogContext.Provider value={value}>
      {children}
      {/* The key remounts the modal so consecutive dialogs reset their focus. */}
      <AccessibleModal
        key={dialog?.id ?? 0}
        isOpen={isOpen}
        onClose={dismiss}
        title={dialog?.title ?? ''}
        description={dialog?.description}
        icon={dialog ? <ToneIcon tone={dialog.tone} /> : undefined}
        initialFocusRef={isDanger ? cancelRef : confirmRef}
        size="sm"
        showCloseButton={false}
      >
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {dialog?.kind === 'confirm' && (
            <button ref={cancelRef} type="button" className="lh-btn lh-btn--sm lh-btn--secondary" onClick={dismiss}>
              {t('dialog.cancel')}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={`lh-btn lh-btn--sm ${isDanger ? 'lh-btn--danger' : 'lh-btn--primary'}`}
            onClick={() => settle(true)}
          >
            {dialog?.confirmLabel ?? t(dialog?.kind === 'notify' ? 'dialog.ok' : 'dialog.confirm')}
          </button>
        </div>
      </AccessibleModal>
    </DialogContext.Provider>
  )
}

export function useDialog(): DialogContextValue {
  const context = useContext(DialogContext)
  if (!context) throw new Error('useDialog must be used within DialogProvider')
  return context
}

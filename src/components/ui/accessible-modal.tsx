'use client'

import { Fragment, ReactNode, RefObject, useEffect, useId, useRef } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { FocusManagement, ScreenReader } from '@/lib/accessibility'

interface AccessibleModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  closeOnOverlayClick?: boolean
  showCloseButton?: boolean
  /** Decorative icon shown before the title. */
  icon?: ReactNode
  /** Element focused on open; defaults to the panel. */
  initialFocusRef?: RefObject<HTMLElement | null>
}

/**
 * Accessible modal component following WCAG 2.1 AA guidelines
 * Features:
 * - Focus trapping and management
 * - Keyboard navigation (Escape to close)
 * - Screen reader announcements
 * - Proper ARIA attributes
 * - Backdrop click handling
 * - Return focus to trigger element
 */
export function AccessibleModal({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = 'md',
  closeOnOverlayClick = true,
  showCloseButton = true,
  icon,
  initialFocusRef
}: AccessibleModalProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  // Store previous focus when modal opens
  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement
      
      // Announce modal opening to screen readers
      ScreenReader.announce(`Modal abierto: ${title}`, 'assertive')
    } else if (previousFocusRef.current) {
      // Restore focus when modal closes
      FocusManagement.restoreFocus(previousFocusRef.current)
      
      // Announce modal closing
      ScreenReader.announce('Modal cerrado', 'polite')
    }
  }, [isOpen, title])

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return

      // Close modal on Escape key
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      // Prevent body scroll when modal is open
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, onClose])

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl'
  }

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog
        as="div"
        className="relative z-[110]"
        onClose={closeOnOverlayClick ? onClose : () => {}}
        initialFocus={initialFocusRef ?? modalRef}
      >
        {/* Backdrop */}
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            aria-hidden="true"
          />
        </Transition.Child>

        {/* Modal container */}
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel
                ref={modalRef}
                className={`
                  w-full ${sizeClasses[size]} transform overflow-hidden
                  p-6 text-left align-middle transition-all focus:outline-none
                `}
                style={{
                  background: 'var(--lh-surface)',
                  border: '1px solid var(--lh-border)',
                  borderRadius: 20,
                  boxShadow: 'var(--lh-shadow-lg)',
                  color: 'var(--lh-fg)',
                  fontFamily: 'var(--lh-font)',
                }}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descriptionId : undefined}
              >
                {/* Header */}
                <div className={`flex items-center mb-4 ${icon ? 'gap-3' : 'justify-between'}`}>
                  {icon}
                  <Dialog.Title
                    as="h2"
                    id={titleId}
                    className="min-w-0 leading-6 break-words"
                    style={{ fontFamily: 'var(--lh-font)', fontSize: 18, fontWeight: 600, letterSpacing: '-.015em', color: 'var(--lh-fg)' }}
                  >
                    {title}
                  </Dialog.Title>

                  {showCloseButton && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="
                        rounded-[10px] p-2
                        focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--lh-accent)]
                        min-h-[44px] min-w-[44px]
                        flex items-center justify-center transition-colors
                      "
                      style={{ color: 'var(--lh-fg2)' }}
                      aria-label="Cerrar modal"
                    >
                      <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Description */}
                {description && (
                  <Dialog.Description
                    id={descriptionId}
                    className="text-sm mb-4 whitespace-pre-line break-words"
                    style={{ color: 'var(--lh-fg2)' }}
                  >
                    {description}
                  </Dialog.Description>
                )}

                {/* Content */}
                <div className="modal-content">
                  {children}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}

// Hook for managing modal state with accessibility
export function useAccessibleModal(initialOpen = false) {
  const [isOpen, setIsOpen] = useState(initialOpen)

  const openModal = () => {
    setIsOpen(true)
  }

  const closeModal = () => {
    setIsOpen(false)
  }

  return {
    isOpen,
    openModal,
    closeModal
  }
}

import { useState } from 'react'

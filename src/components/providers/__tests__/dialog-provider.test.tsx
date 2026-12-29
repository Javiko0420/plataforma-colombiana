import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/components/providers/language-provider', async () => {
  const { getMessages } = await import('@/lib/i18n')
  return { useTranslations: () => ({ t: (key: string) => getMessages('es')[key] ?? key }) }
})

const actions = vi.hoisted(() => ({ deleteEvent: vi.fn() }))
vi.mock('@/app/(main)/eventos/actions', () => actions)

import { DialogProvider, useDialog } from '@/components/providers/dialog-provider'
import UserEvents from '@/components/eventos/UserEvents'
import EventPostingContractModal from '@/components/eventos/EventPostingContractModal'
import JobPostingContractModal from '@/components/jobs/JobPostingContractModal'
import { AccessibleModal } from '@/components/ui/accessible-modal'

const onResult = vi.fn()

function Harness() {
  const { confirm, notify } = useDialog()
  return (
    <>
      <button onClick={async () => onResult(await confirm({ title: '¿Borrar?', confirmLabel: 'Borrar', tone: 'danger' }))}>
        abrir peligro
      </button>
      <button onClick={async () => onResult(await confirm({ title: '¿Seguir?' }))}>abrir normal</button>
      <button onClick={async () => { await notify({ title: 'Guardado', tone: 'success' }); onResult('cerrado') }}>
        avisar
      </button>
      <button
        onClick={async () => {
          const first = await confirm({ title: 'Paso 1' })
          onResult(first && (await confirm({ title: 'Paso 2', tone: 'danger' })))
        }}
      >
        dos pasos
      </button>
    </>
  )
}

const setup = () => {
  render(<DialogProvider><Harness /></DialogProvider>)
  return userEvent.setup()
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

afterEach(() => {
  cleanup()
  onResult.mockReset()
  actions.deleteEvent.mockReset()
})

describe('useDialog', () => {
  it('resolves true when confirmed', async () => {
    const user = setup()
    await user.click(screen.getByText('abrir peligro'))
    await user.click(await screen.findByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true))
  })

  it('resolves false when cancelled', async () => {
    const user = setup()
    await user.click(screen.getByText('abrir peligro'))
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
  })

  it('resolves false once with Escape', async () => {
    const user = setup()
    await user.click(screen.getByText('abrir normal'))
    await screen.findByRole('button', { name: 'Confirmar' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
    expect(onResult).toHaveBeenCalledTimes(1)
  })

  it('starts on Cancel for destructive actions, so Enter never confirms them', async () => {
    const user = setup()
    await user.click(screen.getByText('abrir peligro'))
    const cancel = await screen.findByRole('button', { name: 'Cancelar' })
    await waitFor(() => expect(document.activeElement).toBe(cancel))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
  })

  it('supports consecutive confirmations', async () => {
    const user = setup()
    await user.click(screen.getByText('dos pasos'))
    await screen.findByText('Paso 1')
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByText('Paso 2')
    expect(onResult).not.toHaveBeenCalled()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' })))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true))
  })

  it('notify shows a single button and resolves when dismissed', async () => {
    const user = setup()
    await user.click(screen.getByText('avisar'))
    const ok = await screen.findByRole('button', { name: 'Entendido' })
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull()
    await user.click(ok)
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('cerrado'))
  })
})

describe('stacked modals', () => {
  it.each([
    ['event', EventPostingContractModal],
    ['job', JobPostingContractModal],
  ])('Escape closes only the message shown over the %s terms', async (_name, ContractModal) => {
    const onClose = vi.fn()
    function Stacked() {
      const { notify } = useDialog()
      return (
        <>
          <button onClick={() => void notify({ title: 'Error al aceptar' })}>fallar</button>
          <ContractModal isOpen onClose={onClose} onAccept={vi.fn()} />
        </>
      )
    }
    render(<DialogProvider><Stacked /></DialogProvider>)
    const user = userEvent.setup()
    await user.click(screen.getByText('fallar'))
    await screen.findByRole('button', { name: 'Entendido' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Entendido' })).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('gives every modal its own title id', async () => {
    render(
      <>
        <AccessibleModal isOpen onClose={vi.fn()} title="Uno" description="a"><button>1</button></AccessibleModal>
        <AccessibleModal isOpen onClose={vi.fn()} title="Dos" description="b"><button>2</button></AccessibleModal>
      </>,
    )
    const [one, two] = [await screen.findByText('Uno'), await screen.findByText('Dos')]
    expect(one.id).toBeTruthy()
    expect(one.id).not.toBe(two.id)
  })
})

describe('deleting an event', () => {
  const date = new Date('2030-05-01T18:00:00.000Z')
  const event = {
    id: 'event-1', title: 'Noche de salsa', description: 'Baile', category: 'CULTURAL', eventDate: date,
    location: 'Brisbane', imageUrl: null, ticketLink: null, ticketPrice: null, isHidden: false, ranking: 0,
    userId: 'user-1', createdAt: date, updatedAt: date,
  }

  it('only deletes after confirming in the dialog', async () => {
    actions.deleteEvent.mockResolvedValue({ success: true })
    render(<DialogProvider><UserEvents initialEvents={[event]} /></DialogProvider>)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(actions.deleteEvent).not.toHaveBeenCalled()

    await user.click(await screen.findByRole('button', { name: 'Eliminar' }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar evento' }))
    await waitFor(() => expect(actions.deleteEvent).toHaveBeenCalledWith('event-1'))
  })
})

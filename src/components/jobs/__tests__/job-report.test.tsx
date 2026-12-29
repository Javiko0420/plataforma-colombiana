import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mocks = vi.hoisted(() => ({ status: 'authenticated', locale: 'es' as 'es' | 'en', push: vi.fn(), fetch: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: mocks.status }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/components/providers/language-provider', async () => {
  const { getMessages } = await import('@/lib/i18n')
  return { useTranslations: () => ({ t: (key: string) => getMessages(mocks.locale)[key] ?? key }) }
})

import JobDetailActions from '@/components/jobs/JobDetailActions'
import { DialogProvider } from '@/components/providers/dialog-provider'

const job = { id: 'job-1', title: 'Barista', email: 'a@example.com', phone: null, externalLink: null, expiresAt: new Date(Date.now() + 86_400_000) }

async function openReport() {
  const user = userEvent.setup()
  render(<DialogProvider><JobDetailActions job={job} /></DialogProvider>)
  await user.click(screen.getByText('Reportar anuncio sospechoso'))
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.status = 'authenticated'
  mocks.locale = 'es'
  vi.stubGlobal('fetch', mocks.fetch)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('reporting a job offer', () => {
  it('sends the report before thanking the user', async () => {
    mocks.fetch.mockResolvedValue(new Response('{"success":true}', { status: 201 }))
    const user = await openReport()
    await user.click(await screen.findByText('Posible estafa o información falsa'))
    await user.type(screen.getByLabelText('Detalles (opcional)'), 'Pide dinero')
    await user.click(screen.getByText('Enviar reporte'))
    await screen.findByText('Reporte enviado')
    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('/api/jobs/job-1/report')
    expect(JSON.parse(init.body)).toEqual({ reason: 'MISINFORMATION', details: 'Pide dinero' })
  })

  it('shows the server error instead of a thank you', async () => {
    mocks.fetch.mockResolvedValue(new Response('{"error":"Ya reportaste esta oferta."}', { status: 409 }))
    const user = await openReport()
    await user.click(await screen.findByText('Es spam o publicidad no deseada'))
    await user.click(screen.getByText('Enviar reporte'))
    await screen.findByText('Ya reportaste esta oferta.')
    expect(screen.queryByText('Reporte enviado')).toBeNull()
  })

  it('asks visitors to sign in and brings them back to the offer', async () => {
    mocks.status = 'unauthenticated'
    const user = await openReport()
    await user.click(await screen.findByText('Iniciar sesión'))
    expect(mocks.push).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fempleos%2Fjob-1')
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('waits until the session is known', async () => {
    mocks.status = 'loading'
    await openReport()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the form in English', async () => {
    mocks.locale = 'en'
    const user = userEvent.setup()
    render(<DialogProvider><JobDetailActions job={job} /></DialogProvider>)
    await user.click(screen.getByText('Report suspicious listing'))
    await screen.findByText('Report job offer')
    expect(screen.getAllByRole('dialog')[0].textContent).not.toMatch(/report\.|Reportar|Cancelar/)
  })
})

import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const actions = vi.hoisted(() => ({ adminDeleteJobOffer: vi.fn(), clearJobReports: vi.fn() }))
vi.mock('@/app/(main)/admin/empleos/actions', () => actions)
vi.mock('@/components/providers/dialog-provider', () => ({
  useDialog: () => ({ confirm: vi.fn().mockResolvedValue(true), notify: vi.fn() }),
}))

import JobsAdminTable from '@/components/admin/jobs-admin-table'

beforeEach(() => {
  actions.adminDeleteJobOffer.mockResolvedValue({ success: true })
})

it('lets moderators read a withdrawn offer and confirm the abuse', async () => {
  render(
    <JobsAdminTable
      jobs={[{
        id: 'job-1', title: 'Barista', category: 'x', createdAt: new Date(), deletedAt: new Date(),
        description: 'Paga 50 dólares primero', location: 'Perth', hourlyRate: 30,
        email: 'a@example.com', phone: null, externalLink: null,
        user: { name: 'Autor', email: null },
        reports: [{ id: 'r1', reason: 'MISINFORMATION', details: 'Pide dinero', createdAt: new Date(), reporter: { name: 'Ana', email: null } }],
      }]}
    />,
  )
  expect(screen.getByText('Paga 50 dólares primero')).toBeTruthy()
  expect(screen.getByText('a@example.com')).toBeTruthy()
  expect(screen.queryByText('Editar')).toBeNull()
  await userEvent.click(screen.getByText('Confirmar abuso'))
  await waitFor(() => expect(actions.adminDeleteJobOffer).toHaveBeenCalledWith('job-1'))
})

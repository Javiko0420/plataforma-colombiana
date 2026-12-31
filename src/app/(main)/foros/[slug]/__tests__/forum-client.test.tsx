import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/components/providers/dialog-provider', () => ({
  useDialog: () => ({ confirm: vi.fn(), notify: vi.fn() }),
}))

import ForumClient from '../forum-client'

const es = { error: 'Error al cargar', retry: 'Reintentar', emptyPosts: 'Sin publicaciones' }
const en = { error: 'Could not load', retry: 'Retry', emptyPosts: 'No posts' }

const fetchMock = vi.fn()
const loaded = () => Promise.resolve({ json: async () => ({ success: true, data: [] }) })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

it('does not reload the posts when the language changes', async () => {
  fetchMock.mockImplementation(loaded)
  const { rerender } = render(<ForumClient forumId="f1" currentUser={null} translations={es} />)
  await screen.findByText('Sin publicaciones')

  rerender(<ForumClient forumId="f1" currentUser={null} translations={en} />)
  await screen.findByText('No posts')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('loads the posts again when the forum changes', async () => {
  fetchMock.mockImplementation(loaded)
  const { rerender } = render(<ForumClient forumId="f1" currentUser={null} translations={es} />)
  await screen.findByText('Sin publicaciones')

  rerender(<ForumClient forumId="f2" currentUser={null} translations={es} />)
  await screen.findByText('Sin publicaciones')
  expect(fetchMock).toHaveBeenLastCalledWith('/api/forums/f2/posts')
})

it('leaves the error view once a retry succeeds', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline')).mockImplementation(loaded)
  render(<ForumClient forumId="f1" currentUser={null} translations={es} />)
  expect(await screen.findByText('Error al cargar')).toBeTruthy()

  await userEvent.click(screen.getByText('Reintentar'))
  expect(await screen.findByText('Sin publicaciones')).toBeTruthy()
  expect(screen.queryByText('Error al cargar')).toBeNull()
})

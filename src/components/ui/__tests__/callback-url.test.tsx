import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getServerSession: vi.fn(),
  loginForm: vi.fn(() => null),
  registerForm: vi.fn(() => null),
  query: '',
}))

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useSearchParams: () => new URLSearchParams(mocks.query),
}))
vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }))
vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { name: 'Prueba', hasCompletedProfile: true } },
    status: 'authenticated',
    update: vi.fn(),
  }),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/components/ui/login-form', () => ({ default: mocks.loginForm }))
vi.mock('@/components/ui/register-form', () => ({ default: mocks.registerForm }))

import SignInPage from '@/app/(main)/auth/signin/page'
import SignUpPage from '@/app/(main)/auth/signup/page'
import CompleteProfileForm from '@/app/(main)/perfil/completar/complete-profile-form'

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['sign in', SignInPage, mocks.loginForm],
  ['sign up', SignUpPage, mocks.registerForm],
])('%s page', (_name, Page, form) => {
  const open = (callbackUrl: string) => Page({ searchParams: Promise.resolve({ callbackUrl }) })

  it('only sends signed-in visitors to internal pages', async () => {
    mocks.getServerSession.mockResolvedValue({ user: {} })

    await open('https://example.com')
    expect(mocks.redirect).toHaveBeenLastCalledWith('/')

    await open('/perfil/eventos')
    expect(mocks.redirect).toHaveBeenLastCalledWith('/perfil/eventos')
  })

  it('does not pass an external address to the form', async () => {
    mocks.getServerSession.mockResolvedValue(null)

    render(await open('https://example.com'))
    expect(form).toHaveBeenLastCalledWith({ callbackUrl: undefined }, undefined)

    render(await open('/perfil/eventos'))
    expect(form).toHaveBeenLastCalledWith({ callbackUrl: '/perfil/eventos' }, undefined)
  })
})

describe('complete profile form', () => {
  it.each([
    ['javascript:alert(1)', '/perfil'],
    ['https://example.com', '/perfil'],
    ['/registrar-negocio', '/registrar-negocio'],
  ])('with callbackUrl %s goes to %s', (callbackUrl, destination) => {
    const location = { href: '' }
    vi.stubGlobal('location', location)
    mocks.query = new URLSearchParams({ callbackUrl }).toString()

    render(<CompleteProfileForm />)

    expect(location.href).toBe(destination)
  })
})

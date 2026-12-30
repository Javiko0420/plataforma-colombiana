// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { getInternalPath } from '@/lib/internal-path'

describe('getInternalPath', () => {
  it.each([
    '/',
    '/perfil',
    '/perfil/eventos/crear',
    '/directorio?q=caf%C3%A9&category=SALUD#lista',
    '/empleos/job-1?next=https://example.com',
  ])('keeps the internal path %s', (value) => {
    expect(getInternalPath(value)).toBe(value)
  })

  it.each([
    ['another site', 'https://example.com/perfil'],
    ['a protocol-relative URL', '//example.com'],
    ['a backslash read as a slash', '/\\example.com'],
    ['a tab that browsers remove', '/\t/example.com'],
    ['a line break that browsers remove', '/\n/example.com'],
    ['a path that normalizes to another host', '/.//example.com'],
    ['a parent path that normalizes to another host', '/a/..//example.com'],
    ['a script', 'javascript:alert(1)'],
    ['a script after a space', ' javascript:alert(1)'],
    ['a data URL', 'data:text/html,x'],
    ['a relative path', 'perfil'],
    ['an empty value', ''],
  ])('rejects %s', (_case, value) => {
    expect(getInternalPath(value)).toBeUndefined()
  })

  it('rejects missing and repeated parameters', () => {
    expect(getInternalPath(undefined)).toBeUndefined()
    expect(getInternalPath(null)).toBeUndefined()
    expect(getInternalPath(['/perfil', 'https://example.com'])).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { withConnectionDefaults } from '@/lib/database-url'

const BASE = 'postgresql://user:secret@ep-example-pooler.ap-southeast-2.aws.neon.tech/neondb'

describe('withConnectionDefaults', () => {
  it('adds cold-start tolerant timeouts when they are missing', () => {
    const result = new URL(withConnectionDefaults(`${BASE}?sslmode=require&channel_binding=require`)!)

    expect(result.searchParams.get('connect_timeout')).toBe('15')
    expect(result.searchParams.get('pool_timeout')).toBe('15')
  })

  it('preserves existing parameters, credentials and host', () => {
    const result = new URL(withConnectionDefaults(`${BASE}?sslmode=require&channel_binding=require`)!)

    expect(result.searchParams.get('sslmode')).toBe('require')
    expect(result.searchParams.get('channel_binding')).toBe('require')
    expect(result.username).toBe('user')
    expect(result.password).toBe('secret')
    expect(result.hostname).toBe('ep-example-pooler.ap-southeast-2.aws.neon.tech')
    expect(result.pathname).toBe('/neondb')
  })

  it('never overrides values set explicitly in the environment', () => {
    const result = new URL(withConnectionDefaults(`${BASE}?connect_timeout=30&pool_timeout=0`)!)

    expect(result.searchParams.get('connect_timeout')).toBe('30')
    expect(result.searchParams.get('pool_timeout')).toBe('0')
  })

  it('works when the URL has no query string', () => {
    const result = new URL(withConnectionDefaults(BASE)!)

    expect(result.searchParams.get('connect_timeout')).toBe('15')
    expect(result.searchParams.get('pool_timeout')).toBe('15')
  })

  it('keeps passwords with reserved characters intact', () => {
    const url = 'postgresql://user:p%40ss%2Fw%3Ard@host.example/db'
    const result = new URL(withConnectionDefaults(url)!)

    expect(decodeURIComponent(result.password)).toBe('p@ss/w:rd')
  })

  it('returns undefined when no URL is configured so Prisma reports the missing env', () => {
    expect(withConnectionDefaults(undefined)).toBeUndefined()
    expect(withConnectionDefaults('')).toBeUndefined()
  })

  it('returns non-postgres or unparsable values unchanged', () => {
    expect(withConnectionDefaults('prisma://accelerate.example/?api_key=x')).toBe(
      'prisma://accelerate.example/?api_key=x',
    )
    expect(withConnectionDefaults('not a url')).toBe('not a url')
  })
})

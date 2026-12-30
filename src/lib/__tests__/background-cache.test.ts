// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ after: vi.fn(), unstableCache: vi.fn() }))

vi.mock('next/server', () => ({ after: mocks.after }))
vi.mock('next/cache', () => ({ unstable_cache: mocks.unstableCache }))

import { cachedInBackground } from '@/lib/background-cache'

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  // Stand-in for a refresh: Next calls the wrapped function when data is stale.
  mocks.unstableCache.mockImplementation((refresh: () => Promise<unknown>) => refresh)
})

afterEach(() => vi.useRealTimers())

function registeredTask(): Promise<unknown> {
  expect(mocks.after).toHaveBeenCalledOnce()
  return mocks.after.mock.calls[0][0] as Promise<unknown>
}

describe('cachedInBackground', () => {
  it('registers the refresh as soon as it starts and holds it until the data is stored', async () => {
    let finishQuery: (value: string) => void = () => {}
    const load = cachedInBackground(() => new Promise<string>((resolve) => { finishQuery = resolve }), ['key'], 60)

    const result = load()
    let released = false
    void registeredTask().then(() => { released = true })

    await vi.advanceTimersByTimeAsync(5_000)
    expect(released).toBe(false)

    finishQuery('fresh')
    expect(await result).toBe('fresh')
    expect(released).toBe(false)

    await vi.advanceTimersByTimeAsync(1_000)
    expect(released).toBe(true)
  })

  it('passes a failed query to the caller without rejecting the registered task', async () => {
    const load = cachedInBackground(() => Promise.reject(new Error('database unavailable')), ['key'], 60)

    await expect(load()).rejects.toThrow('database unavailable')
    await expect(registeredTask()).resolves.toBeUndefined()
  })

  it('keeps the query source in the key so changing it does not serve the old shape', () => {
    const query = async () => ['v2']
    cachedInBackground(query, ['home-jobs'], 60)

    expect(mocks.unstableCache).toHaveBeenCalledWith(
      expect.any(Function),
      ['home-jobs', query.toString()],
      { revalidate: 60 },
    )
  })
})

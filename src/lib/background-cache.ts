import { unstable_cache } from 'next/cache'
import { after } from 'next/server'

/** Time for Next to store the refreshed value, which it does after the query. */
const STORE_GRACE_MS = 1_000

/**
 * `unstable_cache` whose background refresh survives the end of the response.
 *
 * Next hands pending refreshes to the platform once, when the page shell is
 * ready. Components inside <Suspense> find out later that their data is stale,
 * so nobody waits for that refresh: the function is suspended with database
 * connections half open, and every query fails together (P1001/P2024) when the
 * next request wakes it up. `after` registers the work the moment it starts.
 */
export function cachedInBackground<T>(
  query: () => Promise<T>,
  keyParts: string[],
  revalidate: number,
): () => Promise<T> {
  return unstable_cache(
    () => {
      const result = query()
      after(
        result.then(
          () => new Promise<void>((resolve) => setTimeout(resolve, STORE_GRACE_MS)),
          // The caller already receives and reports this error.
          () => undefined,
        ),
      )
      return result
    },
    // unstable_cache keys on the function source, which is now always this
    // wrapper: add the query's own so a change to it still starts a new entry.
    [...keyParts, query.toString()],
    { revalidate },
  )
}

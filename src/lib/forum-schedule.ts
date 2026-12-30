/** Brisbane has no daylight saving: always UTC+10. */
const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000
const HALF_DAY_MS = 12 * 60 * 60 * 1000

export interface ForumDay {
  /** Brisbane calendar date, `YYYY-MM-DD`. */
  date: string
  startDate: Date
  endDate: Date
}

/**
 * Brisbane day whose midnight is closest to `now`. The renewal cron runs around
 * that midnight, and this picks the same day if it fires a bit early or late.
 */
export function getForumDay(now: Date): ForumDay {
  const date = new Date(now.getTime() + BRISBANE_OFFSET_MS + HALF_DAY_MS).toISOString().slice(0, 10)
  return {
    date,
    startDate: new Date(`${date}T00:00:00.000+10:00`),
    endDate: new Date(`${date}T23:59:59.999+10:00`),
  }
}

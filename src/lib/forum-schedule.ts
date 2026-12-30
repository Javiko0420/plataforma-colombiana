/** Brisbane has no daylight saving: always UTC+10. */
const BRISBANE_OFFSET_MS = 10 * 60 * 60 * 1000

/**
 * Leeway around midnight. The renewal cron is scheduled at 23:59 but may fire a
 * bit early or late, so forums ending within this time are due for renewal.
 */
export const RENEWAL_MARGIN_MS = 2 * 60 * 60 * 1000

export interface ForumDay {
  /** Brisbane calendar date, `YYYY-MM-DD`. */
  date: string
  startDate: Date
  endDate: Date
}

/**
 * Brisbane day to open forums for: today, or tomorrow when it is about to start.
 */
export function getForumDay(now: Date): ForumDay {
  const date = new Date(now.getTime() + BRISBANE_OFFSET_MS + RENEWAL_MARGIN_MS).toISOString().slice(0, 10)
  return {
    date,
    startDate: new Date(`${date}T00:00:00.000+10:00`),
    endDate: new Date(`${date}T23:59:59.999+10:00`),
  }
}

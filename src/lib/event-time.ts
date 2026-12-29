import { format } from 'date-fns'
import { es } from 'date-fns/locale'

/**
 * Event dates are wall-clock times: the web form and the mobile app send what
 * the organizer typed, without an offset, and it is stored labelled as UTC.
 * Never convert them to the viewer's time zone or compare them with the real
 * current instant; use these helpers instead.
 */

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/

/** Perth is UTC+8 all year. */
const PERTH_OFFSET_MS = 8 * 60 * 60 * 1000

/** Parses submitted event dates the same way in any server time zone. */
export function parseEventDate(value: string | Date): Date {
  if (typeof value === 'string' && LOCAL_DATE_TIME.test(value) && !HAS_OFFSET.test(value)) {
    return new Date(`${value}Z`)
  }
  return new Date(value)
}

/**
 * Current wall-clock time, comparable with stored event dates. Events do not
 * record their city, so this uses Perth, the last mainland state capital to
 * reach any given time: an event never counts as past before it starts there.
 */
export function eventNow(): Date {
  return new Date(Date.now() + PERTH_OFFSET_MS)
}

/** Formats a stored event date as it was typed, whatever the runtime time zone. */
export function formatEventDate(value: string | Date, pattern: string): string {
  const date = new Date(value)
  const wallClock = new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  )
  return format(wallClock, pattern, { locale: es })
}

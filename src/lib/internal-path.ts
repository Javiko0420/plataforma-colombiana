/** Placeholder origin, only used to detect values that leave the site. */
const SITE = 'http://site.invalid'

/**
 * Returns a URL parameter as a path inside this site, or undefined when it is
 * missing or points anywhere else (other sites, `javascript:` URLs...).
 *
 * The value is parsed like a browser would: checking only the first characters
 * would accept values such as `/\example.com`, which leave the site.
 */
export function getInternalPath(value: string | string[] | null | undefined): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/')) return undefined

  try {
    const url = new URL(value, SITE)
    const path = `${url.pathname}${url.search}${url.hash}`
    // Dot segments can leave a path that starts with `//`, i.e. another host.
    return url.origin === SITE && !path.startsWith('//') ? path : undefined
  } catch {
    return undefined
  }
}

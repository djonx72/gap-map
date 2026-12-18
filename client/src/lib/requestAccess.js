/**
 * Returns the href for "Request pilot access" links on the landing page:
 * 1. `VITE_PILOT_REQUEST_URL` if set (trimmed non-empty)
 * 2. `mailto:<VITE_CONTACT_EMAIL>` if `VITE_CONTACT_EMAIL` is set
 * 3. `null` otherwise (callers should render the school-administrator fallback text)
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | null}
 */
export function getRequestAccessHref(env = import.meta.env) {
  const url = typeof env?.VITE_PILOT_REQUEST_URL === 'string'
    ? env.VITE_PILOT_REQUEST_URL.trim()
    : ''
  if (url) {
    return url
  }

  const email = typeof env?.VITE_CONTACT_EMAIL === 'string'
    ? env.VITE_CONTACT_EMAIL.trim()
    : ''
  if (email) {
    return `mailto:${email}?subject=${encodeURIComponent('GapMap pilot access request')}`
  }

  return null
}

export const REQUEST_ACCESS_FALLBACK =
  'Ask your school administrator for your school code.'

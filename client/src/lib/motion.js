/**
 * Lazy, memoised loader for anime.js v4 and motion environment helpers.
 *
 * Rules:
 * - Only anime.js v4 named exports (animate, createTimeline, stagger, svg, onScroll, utils).
 * - Loaded dynamically after first paint so the main bundle stays lean.
 */

let animePromise = null

function afterFirstPaint() {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setTimeout(resolve, 0)
      })
    })
  })
}

/**
 * Memoised dynamic import of our tree-shaken anime.js v4 subset after first paint.
 * @returns {Promise<typeof import('./animeBundle.js')>}
 */
export function loadAnime() {
  if (!animePromise) {
    animePromise = afterFirstPaint().then(() => import('./animeBundle.js'))
  }
  return animePromise
}

/**
 * Marks the root <html> element as JS-motion-ready after mount so
 * IntersectionObserver-based fallback reveals can opt into hidden-initial states.
 */
export function markMotionOk() {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.add('motion-ok')
  }
}

/**
 * Returns true when the user prefers reduced motion OR the dev preview toggle is active.
 */
export function prefersReducedMotion() {
  if (typeof document !== 'undefined') {
    if (document.documentElement?.getAttribute('data-reduced-motion') === 'true') {
      return true
    }
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return false
}

/**
 * Returns true if CSS scroll-driven view() timelines are supported.
 */
export function supportsViewTimeline() {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('animation-timeline', 'view()')
  )
}

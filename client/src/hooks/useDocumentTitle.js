import { useEffect } from 'react'

const DEFAULT_TITLE = 'GapMap — See what each student is missing, and what to teach next'

/**
 * Sets `document.title` to `"<title> · GapMap"` while the page is mounted.
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    document.title = title ? `${title} · GapMap` : DEFAULT_TITLE
    return () => {
      document.title = DEFAULT_TITLE
    }
  }, [title])
}

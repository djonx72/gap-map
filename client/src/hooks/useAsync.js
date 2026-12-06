/**
 * useAsync — reusable data-fetching hook with unmount-safe state updates,
 * HTTP status tracking (e.g. 404 detection), and manual reload support.
 */
import { useState, useEffect, useCallback, useRef } from 'react'

export function useAsync(asyncFn, { enabled = true, initialData = null } = {}) {
  const [data, setData]       = useState(initialData)
  const [loading, setLoading] = useState(Boolean(enabled))
  const [error, setError]     = useState(null)
  const [status, setStatus]   = useState(null)
  const mountedRef            = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const run = useCallback(async () => {
    setLoading(true)
    setError(null)
    setStatus(null)
    try {
      const result = await asyncFn()
      if (mountedRef.current) {
        setData(result)
      }
      return result
    } catch (err) {
      if (mountedRef.current) {
        setError(err?.message || 'An unexpected error occurred.')
        setStatus(err?.status ?? null)
      }
      return null
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [asyncFn])

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    run()
  }, [enabled, run])

  return { data, loading, error, status, reload: run, setData }
}

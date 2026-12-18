/**
 * AuthContext.jsx — application-wide authentication state.
 *
 * Lazily loads supabaseClient on public routes ("/", "/privacy") when no stored
 * Supabase session or auth hash is present so anonymous visitors on the landing
 * page do not pay the @supabase/supabase-js parse/bootup cost on first paint.
 * Logged-in users, recovery links, and all app routes load Supabase immediately
 * with zero flash of the landing page.
 */
import { useEffect, useState, useRef, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { AuthContext } from './authContextValue.js'

const RECOVERY_STORAGE_KEY = 'gapmap_recovery_session'
const PUBLIC_DEFERRED_PATHS = new Set(['/', '/privacy'])

let supabasePromise = null
function getSupabase() {
  if (!supabasePromise) {
    supabasePromise = import('../lib/supabaseClient.js').then((m) => m.default)
  }
  return supabasePromise
}

function hasRecoveryHashInUrl() {
  try {
    const hash = window.location?.hash || ''
    const params = new URLSearchParams(hash.replace(/^#/, ''))
    return params.get('type') === 'recovery'
  } catch {
    return false
  }
}

function hasAuthHashInUrl() {
  try {
    const hash = window.location?.hash || ''
    return hash.includes('access_token=') || hash.includes('type=recovery')
  } catch {
    return false
  }
}

function hasStoredSupabaseSession() {
  try {
    const storage = window.localStorage
    if (!storage) return false
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && /^sb-.*-auth-token$/.test(key) && storage.getItem(key)) {
        return true
      }
    }
    return false
  } catch {
    return false
  }
}

function shouldDeferAuthInit(pathname) {
  if (typeof window === 'undefined') return false
  if (!PUBLIC_DEFERRED_PATHS.has(pathname || '/')) return false
  if (hasAuthHashInUrl() || readStoredRecoveryFlag() || hasStoredSupabaseSession()) {
    return false
  }
  return true
}

function readStoredRecoveryFlag() {
  try {
    return window.sessionStorage?.getItem(RECOVERY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeStoredRecoveryFlag(enabled) {
  try {
    if (enabled) {
      window.sessionStorage?.setItem(RECOVERY_STORAGE_KEY, '1')
    } else {
      window.sessionStorage?.removeItem(RECOVERY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

async function fetchProfileRow(userId) {
  const supabase = await getSupabase()
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single()

  if (error) {
    return null
  }
  return data
}

export function AuthProvider({ children }) {
  const { pathname } = useLocation()
  const initialRecovery = hasRecoveryHashInUrl() || readStoredRecoveryFlag()
  if (initialRecovery) {
    writeStoredRecoveryFlag(true)
  }

  const deferInit = shouldDeferAuthInit(pathname)
  const hasConnectedRef = useRef(false)

  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(!deferInit)
  const [isRecoverySession, setIsRecoverySession] = useState(initialRecovery)
  const userRef = useRef(null)
  const recoveryRef = useRef(initialRecovery)

  const setRecoveryFlag = useCallback((value) => {
    recoveryRef.current = value
    setIsRecoverySession(value)
    writeStoredRecoveryFlag(value)
  }, [])

  const clearRecoverySession = useCallback(() => {
    setRecoveryFlag(false)
  }, [setRecoveryFlag])

  const reloadProfile = useCallback(async (explicitUserId) => {
    const targetId = explicitUserId || userRef.current?.id
    if (!targetId) return null

    const prof = await fetchProfileRow(targetId)
    setProfile(prof)
    return prof
  }, [])

  useEffect(() => {
    let active = true
    let unsubscribe = null

    async function connectSupabase() {
      const supabase = await getSupabase()
      if (!active) return

      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!active) return

        const sessionUser = session?.user ?? null
        userRef.current = sessionUser
        setUser(sessionUser)

        if (!sessionUser) {
          setProfile(null)
          if (!hasRecoveryHashInUrl()) {
            setRecoveryFlag(false)
          }
        } else if (recoveryRef.current || hasRecoveryHashInUrl()) {
          setRecoveryFlag(true)
          setProfile(null)
        } else {
          const prof = await fetchProfileRow(sessionUser.id)
          if (active) setProfile(prof)
        }
      } finally {
        if (active) setLoading(false)
      }

      if (!active) return

      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return

        if (event === 'PASSWORD_RECOVERY') {
          const sessionUser = session?.user ?? null
          userRef.current = sessionUser
          setUser(sessionUser)
          setProfile(null)
          setRecoveryFlag(true)
          setLoading(false)
          return
        }

        if (event === 'SIGNED_OUT') {
          userRef.current = null
          setUser(null)
          setProfile(null)
          setRecoveryFlag(false)
          setLoading(false)
          return
        }

        const sessionUser = session?.user ?? null
        userRef.current = sessionUser
        setUser(sessionUser)

        if (!sessionUser) {
          setProfile(null)
          setLoading(false)
          return
        }

        if (recoveryRef.current) {
          setProfile(null)
          setLoading(false)
          return
        }

        setTimeout(() => {
          if (!active || recoveryRef.current) return
          fetchProfileRow(sessionUser.id).then((prof) => {
            if (active && !recoveryRef.current && userRef.current?.id === sessionUser.id) {
              setProfile(prof)
            }
          })
        }, 0)
      })

      unsubscribe = () => subscription.unsubscribe()
    }

    if (!deferInit && !hasConnectedRef.current) {
      hasConnectedRef.current = true
      setLoading(true)
      connectSupabase()
    }

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [deferInit, setRecoveryFlag])

  const logout = useCallback(async () => {
    try {
      const supabase = await getSupabase()
      await supabase.auth.signOut()
    } finally {
      userRef.current = null
      setUser(null)
      setProfile(null)
      setRecoveryFlag(false)
    }
  }, [setRecoveryFlag])

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isRecoverySession,
        logout,
        reloadProfile,
        clearRecoverySession,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

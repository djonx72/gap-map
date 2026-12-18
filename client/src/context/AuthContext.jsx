/**
 * AuthContext.jsx — application-wide authentication state.
 *
 * Provides:
 *  - user:               Supabase auth user object, or null if not signed in.
 *  - profile:            Row from the `profiles` table for the current user, or null.
 *  - loading:            true while the initial session check and profile fetch are in flight.
 *  - isRecoverySession:  true when the active session originated from a password-recovery link
 *                        (PASSWORD_RECOVERY event or #type=recovery URL hash). While true,
 *                        profile fetching is skipped and ProtectedRoute redirects to /reset-password.
 *  - logout():           Signs out via Supabase and clears recovery state.
 *  - clearRecoverySession(): Clears the recovery session flag.
 *  - reloadProfile:      Re-fetches the user's profile (accepts an optional explicit userId).
 */
import { useEffect, useState, useRef, useCallback } from 'react'
import supabase from '../lib/supabaseClient.js'
import { AuthContext } from './authContextValue.js'

const RECOVERY_STORAGE_KEY = 'gapmap_recovery_session'

function hasRecoveryHashInUrl() {
  try {
    const hash = window.location?.hash || ''
    const params = new URLSearchParams(hash.replace(/^#/, ''))
    return params.get('type') === 'recovery'
  } catch {
    return false
  }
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
  const initialRecovery = hasRecoveryHashInUrl() || readStoredRecoveryFlag()
  if (initialRecovery) {
    writeStoredRecoveryFlag(true)
  }

  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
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

    async function initSession() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!active) return

        const sessionUser = session?.user ?? null
        userRef.current = sessionUser
        setUser(sessionUser)

        if (!sessionUser) {
          setProfile(null)
          // Clear stale recovery flag if no session exists and URL doesn't carry a fresh recovery hash
          if (!hasRecoveryHashInUrl()) {
            setRecoveryFlag(false)
          }
          return
        }

        // Never fetch profile or treat a recovery session as a normal logged-in session
        if (recoveryRef.current || hasRecoveryHashInUrl()) {
          setRecoveryFlag(true)
          setProfile(null)
          return
        }

        const prof = await fetchProfileRow(sessionUser.id)
        if (active) setProfile(prof)
      } finally {
        if (active) setLoading(false)
      }
    }

    initSession()

    // Keep callback synchronous to avoid Supabase auth lock deadlocks;
    // defer profile fetch to the next tick when a non-recovery session user is present.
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

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [setRecoveryFlag])

  const logout = useCallback(async () => {
    try {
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

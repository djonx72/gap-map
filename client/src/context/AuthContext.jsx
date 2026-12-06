/**
 * AuthContext.jsx — application-wide authentication state.
 *
 * Provides:
 *  - user:          Supabase auth user object, or null if not signed in.
 *  - profile:       Row from the `profiles` table for the current user, or null.
 *  - loading:       true while the initial session check and profile fetch are in flight.
 *  - logout():      Signs out via Supabase; consuming pages redirect to /login afterward.
 *  - reloadProfile: Re-fetches the user's profile (accepts an optional explicit userId to
 *                   avoid stale-closure issues right after signUp / signIn).
 *
 * One Supabase client instance is imported from lib/supabaseClient.js.
 * Profile queries are never awaited inside the `onAuthStateChange` callback
 * (Supabase recommends keeping the callback synchronous to avoid auth deadlocks).
 */
import { useEffect, useState, useRef, useCallback } from 'react'
import supabase from '../lib/supabaseClient.js'
import { AuthContext } from './authContextValue.js'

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
  const [user, setUser]       = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const userRef = useRef(null)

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

        if (sessionUser) {
          const prof = await fetchProfileRow(sessionUser.id)
          if (active) setProfile(prof)
        } else {
          setProfile(null)
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    initSession()

    // Keep callback synchronous to avoid Supabase auth lock deadlocks;
    // defer profile fetch to the next tick when a session user is present.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return

      const sessionUser = session?.user ?? null
      userRef.current = sessionUser
      setUser(sessionUser)

      if (!sessionUser) {
        setProfile(null)
        setLoading(false)
        return
      }

      setTimeout(() => {
        if (!active) return
        fetchProfileRow(sessionUser.id).then((prof) => {
          if (active && userRef.current?.id === sessionUser.id) {
            setProfile(prof)
          }
        })
      }, 0)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const logout = useCallback(async () => {
    await supabase.auth.signOut()
    userRef.current = null
    setUser(null)
    setProfile(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, profile, loading, logout, reloadProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

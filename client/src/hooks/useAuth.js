import { useContext } from 'react'
import { AuthContext } from '../context/authContextValue.js'

/**
 * useAuth — hook to consume AuthContext.
 * Must be used inside <AuthProvider>.
 */
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (ctx === null) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}

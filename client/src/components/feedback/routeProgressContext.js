import { createContext, useContext } from 'react'

export const ProgressContext = createContext(null)

export function useProgress() {
  const ctx = useContext(ProgressContext)
  if (!ctx) {
    return { start: () => {}, done: () => {} }
  }
  return ctx
}

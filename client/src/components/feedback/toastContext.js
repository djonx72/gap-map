import { createContext, useContext } from 'react'

export const ToastContext = createContext(null)

const noop = () => {}
const NOOP_TOAST = Object.assign(noop, {
  success: noop,
  error: noop,
  info: noop,
  dismiss: noop,
  clear: noop,
})

const FALLBACK_CTX = {
  toast: NOOP_TOAST,
  dismiss: noop,
  clear: noop,
}

export function useToast() {
  const ctx = useContext(ToastContext)
  return ctx || FALLBACK_CTX
}

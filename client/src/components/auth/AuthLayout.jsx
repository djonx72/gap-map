/**
 * AuthLayout — shared split-screen shell for Login, Signup, ForgotPassword, and ResetPassword.
 */
import SignaturePanel from './SignaturePanel.jsx'
import GapMapLogo from '../common/GapMapLogo.jsx'
import '../../styles/auth.css'

export default function AuthLayout({
  title,
  subtitle,
  ariaLabel,
  children,
  footer,
}) {
  return (
    <div className="min-h-screen flex flex-col bg-paper">
      {/* Mobile top band */}
      <div className="md:hidden flex items-center justify-center py-6 px-6 bg-ink min-h-[80px]">
        <GapMapLogo size="lg" inverted />
      </div>

      {/* Main split layout */}
      <div className="flex flex-1 flex-col md:flex-row">
        <main
          className="flex flex-1 flex-col justify-center px-8 py-12 md:px-16 lg:px-24"
          aria-label={ariaLabel}
        >
          <div className="w-full max-w-sm mx-auto">
            <div className="gm-auth-rise hidden md:block mb-10" style={{ '--i': 0 }}>
              <GapMapLogo size="md" />
            </div>

            <div className="gm-auth-rise mb-8" style={{ '--i': 1 }}>
              <h1 className="font-display text-4xl font-semibold leading-tight mb-2 text-ink">
                {title}
              </h1>
              {subtitle && (
                <p className="text-sm text-slate">
                  {subtitle}
                </p>
              )}
            </div>

            <div className="gm-auth-rise" style={{ '--i': 2 }}>
              {children}
            </div>

            {footer && (
              <div className="gm-auth-rise mt-6 text-sm text-center text-slate" style={{ '--i': 3 }}>
                {footer}
              </div>
            )}
          </div>
        </main>

        <aside
          className="hidden md:flex md:w-5/12 lg:w-[45%] bg-ink min-h-full"
          aria-hidden="true"
        >
          <SignaturePanel />
        </aside>
      </div>
    </div>
  )
}

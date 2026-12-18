/**
 * Button — general-purpose button using GapMap Tailwind theme tokens.
 *
 * Props:
 *  - children: button label
 *  - loading: boolean — shows a spinner and disables interaction
 *  - disabled: boolean — disables interaction
 *  - type: 'button' | 'submit' (default: 'button')
 *  - onClick: optional click handler
 *  - variant: 'primary' (default, amber) | 'secondary' (ink border/text)
 *  - className: optional additional classes
 */
import Spinner from './Spinner.jsx'

export default function Button({
  children,
  loading = false,
  disabled = false,
  type = 'button',
  onClick,
  variant = 'primary',
  className = '',
}) {
  const isPrimary = variant === 'primary'
  const isDanger = variant === 'danger'
  const isDisabled = loading || disabled

  const variantClasses = isPrimary
    ? 'bg-amber text-white hover:bg-amber-hover disabled:bg-amber-hover border-0'
    : isDanger
      ? 'bg-brick text-white hover:opacity-90 disabled:opacity-60 border-0'
      : 'bg-transparent text-ink border border-ink hover:bg-ink hover:text-white disabled:hover:bg-transparent disabled:hover:text-ink'

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={loading}
      className={`flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-85 ${variantClasses} ${className}`}
    >
      {loading && <Spinner color={isPrimary || isDanger ? 'white' : 'ink'} />}
      {children}
    </button>
  )
}

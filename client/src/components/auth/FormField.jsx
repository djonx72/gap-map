/**
 * FormField — a labeled input wrapper with smooth focus ring, label/border
 * colour transitions, cross-fading helper text, and grid-rows inline error slide-in.
 */
import { useReducedMotion } from '../../hooks/useReducedMotion.js'

export default function FormField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder = '',
  helperText,
  helperKey,
  error,
  autoComplete,
  list,
  required = false,
  disabled = false,
  children,
}) {
  const reduced = useReducedMotion()
  const hasError = Boolean(error)

  return (
    <div className="group flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className={`block text-sm font-medium transition-colors duration-150 ${
          hasError
            ? 'text-brick'
            : 'text-charcoal group-focus-within:text-ink'
        }`}
      >
        {label}
        {required && (
          <span className="sr-only"> (required)</span>
        )}
      </label>

      <div className="relative flex items-center">
        <input
          id={id}
          name={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          list={list}
          required={required}
          disabled={disabled}
          aria-describedby={
            [helperText && !hasError && `${id}-helper`, hasError && `${id}-error`]
              .filter(Boolean)
              .join(' ') || undefined
          }
          aria-invalid={hasError ? 'true' : undefined}
          className={`gm-input-focus w-full px-3.5 py-2.5 text-sm rounded-lg border bg-surface text-charcoal outline-none disabled:bg-paper disabled:text-slate disabled:cursor-not-allowed ${
            hasError
              ? 'border-brick focus:border-brick'
              : 'border-border-input focus:border-amber'
          } ${children ? 'pr-11' : ''}`}
        />
        {children && (
          <div className="absolute right-3 flex items-center">
            {children}
          </div>
        )}
      </div>

      {helperText && !hasError && (
        <p
          key={helperKey || helperText}
          id={`${id}-helper`}
          className="gm-helper-swap text-xs text-slate"
        >
          {helperText}
        </p>
      )}

      {/* Inline error slides in via grid-template-rows 0fr -> 1fr */}
      <div
        className="grid"
        style={{
          gridTemplateRows: hasError ? '1fr' : '0fr',
          transition: reduced ? 'none' : 'grid-template-rows 200ms var(--ease-out)',
        }}
      >
        <div className="overflow-hidden">
          {hasError && (
            <p id={`${id}-error`} role="alert" className="text-xs text-brick pt-0.5">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

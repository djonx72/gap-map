/**
 * FormField — a labeled input wrapper.
 */
export default function FormField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder = '',
  helperText,
  error,
  autoComplete,
  list,
  required = false,
  disabled = false,
  children,
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-charcoal"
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
            [helperText && `${id}-helper`, error && `${id}-error`]
              .filter(Boolean)
              .join(' ') || undefined
          }
          aria-invalid={error ? 'true' : undefined}
          className={`w-full px-3.5 py-2.5 text-sm rounded-lg border bg-surface text-charcoal transition-colors duration-150 outline-none disabled:bg-paper disabled:text-slate disabled:cursor-not-allowed ${
            error
              ? 'border-[#c0392b] focus:border-[#c0392b]'
              : 'border-border-input focus:border-amber'
          } ${children ? 'pr-11' : ''}`}
        />
        {children && (
          <div className="absolute right-3 flex items-center">
            {children}
          </div>
        )}
      </div>

      {helperText && !error && (
        <p id={`${id}-helper`} className="text-xs text-slate">
          {helperText}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-[#c0392b]">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * SegmentedControl — accessible radio-group pill toggle shared across forms and filters.
 *
 * Props:
 *  - options: Array<{ id: string, label: string }>
 *  - value: string
 *  - onChange: (id: string) => void
 *  - ariaLabel: string
 *  - disabled?: boolean
 *  - size?: 'sm' | 'md'
 *  - fullWidth?: boolean
 */
export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  size = 'sm',
  fullWidth = false,
}) {
  const paddingClass = size === 'md' ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'

  return (
    <div
      className={`${fullWidth ? 'flex overflow-x-auto' : 'inline-flex'} rounded-lg p-1 bg-control-bg`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map(opt => {
        const selected = value === opt.id
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            className={`${fullWidth ? 'flex-1 min-w-0' : ''} ${paddingClass} rounded-md font-medium transition-all duration-150 cursor-pointer disabled:cursor-default whitespace-nowrap ${
              selected
                ? 'bg-ink text-paper shadow-sm'
                : 'bg-transparent text-slate hover:text-charcoal'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * SegmentedControl — accessible radio-group pill toggle shared across forms and filters.
 * Backed by AnimatedTabs (mode="radio") for sliding transform indicator, roving tabindex,
 * and arrow-key navigation.
 *
 * Props:
 *  - options: Array<{ id: string, label: string, icon?: React.ReactNode, buttonId?: string }>
 *  - value: string
 *  - onChange: (id: string) => void
 *  - ariaLabel: string
 *  - disabled?: boolean
 *  - size?: 'sm' | 'md'
 *  - fullWidth?: boolean
 */
import AnimatedTabs from '../motion/AnimatedTabs.jsx'

export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  size = 'sm',
  fullWidth = false,
}) {
  return (
    <AnimatedTabs
      mode="radio"
      options={options}
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      disabled={disabled}
      size={size}
      fullWidth={fullWidth}
    />
  )
}

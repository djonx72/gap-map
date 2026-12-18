/**
 * AuthButton — full-width primary CTA button for auth forms.
 */
import Button from '../common/Button.jsx'

export default function AuthButton({
  children,
  loading = false,
  status = 'idle',
  disabled = false,
  type = 'submit',
  onClick,
  ...rest
}) {
  return (
    <Button
      type={type}
      onClick={onClick}
      loading={loading}
      status={status}
      disabled={disabled}
      variant="primary"
      className="w-full"
      {...rest}
    >
      {children}
    </Button>
  )
}

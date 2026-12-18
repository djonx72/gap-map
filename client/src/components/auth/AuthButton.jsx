/**
 * AuthButton — full-width primary CTA button for auth forms.
 */
import Button from '../common/Button.jsx'

export default function AuthButton({ children, loading = false, disabled = false, type = 'submit', onClick }) {
  return (
    <Button
      type={type}
      onClick={onClick}
      loading={loading}
      disabled={disabled}
      variant="primary"
      className="w-full"
    >
      {children}
    </Button>
  )
}

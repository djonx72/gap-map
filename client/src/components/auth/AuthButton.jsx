/**
 * AuthButton — full-width primary CTA button for auth forms.
 */
import Button from '../common/Button.jsx'

export default function AuthButton({ children, loading = false, type = 'submit', onClick }) {
  return (
    <Button
      type={type}
      onClick={onClick}
      loading={loading}
      variant="primary"
      className="w-full"
    >
      {children}
    </Button>
  )
}

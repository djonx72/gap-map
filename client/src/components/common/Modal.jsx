/**
 * Modal — backward-compatible wrapper over native <Dialog>.
 */
import Dialog from '../feedback/Dialog.jsx'

export default function Modal({
  open,
  title,
  onClose,
  disableClose = false,
  maxWidthClass = 'max-w-lg',
  variant = 'modal',
  children,
}) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      disableClose={disableClose}
      maxWidthClass={maxWidthClass}
      variant={variant}
    >
      {children}
    </Dialog>
  )
}

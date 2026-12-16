'use client'

/** A button that opens a QR code and its settings in a modal. /console/qr shows the panel itself. */
import { useState, type ReactNode } from 'react'
import { QrCode } from 'lucide-react'
import { Button, type ButtonProps } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { QrManagementPanel, type QrManagementPanelProps } from './QrManagementPanel'

export function QrModalButton({ size, picker, entityId, ...panel }: Omit<QrManagementPanelProps, 'embedded' | 'entityId'> & {
  /** Undefined until one is chosen in `picker`. */
  entityId: string | undefined
  size?: ButtonProps['size']
  /** Shown above the code, e.g. to choose the branch. */
  picker?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size={size}
        aria-haspopup="dialog"
        leftIcon={<QrCode className="h-4 w-4" aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        {panel.title}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={panel.title} description={panel.description} size="xl">
        {picker}
        {/* A new code starts clean: no confirmation left open from the last one. */}
        {entityId && <QrManagementPanel key={entityId} entityId={entityId} {...panel} embedded />}
      </Modal>
    </>
  )
}

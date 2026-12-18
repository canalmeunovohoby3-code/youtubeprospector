import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/utils'

type ClearModuleButtonProps = {
  label: string
  dialogTitle: string
  dialogDescription: string
  confirmLabel?: string
  onClear: () => Promise<void>
  disabled?: boolean
  disabledTitle?: string
  successTitle?: string
  successDescription?: string
}

export function ClearModuleButton({
  label,
  dialogTitle,
  dialogDescription,
  confirmLabel = 'Limpar tudo',
  onClear,
  disabled = false,
  disabledTitle,
  successTitle = 'Dados removidos',
  successDescription,
}: ClearModuleButtonProps) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

  const handleConfirm = async () => {
    setClearing(true)
    try {
      await onClear()
      setOpen(false)
      toast({
        tone: 'success',
        title: successTitle,
        description: successDescription,
      })
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível limpar',
        description: getErrorMessage(error),
      })
    } finally {
      setClearing(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={disabled ? disabledTitle : dialogTitle}
        className="text-danger hover:border-danger/40 hover:text-danger"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        title={dialogTitle}
        description={dialogDescription}
        confirmLabel={confirmLabel}
        loading={clearing}
        onConfirm={() => void handleConfirm()}
        onClose={() => {
          if (!clearing) setOpen(false)
        }}
      />
    </>
  )
}

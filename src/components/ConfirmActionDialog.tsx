import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog'

interface ConfirmActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  busyLabel?: string
  busy?: boolean
  danger?: boolean
  onConfirm: () => void | Promise<void>
}

export default function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  busyLabel = 'Salvando...',
  busy = false,
  danger = false,
  onConfirm,
}: ConfirmActionDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => { if (!busy) onOpenChange(nextOpen) }}>
      <AlertDialogContent className="border border-white/10 bg-surface-2 text-ink shadow-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-sora text-xl">{title}</AlertDialogTitle>
          <AlertDialogDescription className="leading-6 text-ink-2">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} className="secondary-button min-h-10 border-white/10 bg-white/5 text-sm text-ink hover:bg-white/10">
            Voltar
          </AlertDialogCancel>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className={`${danger ? 'rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-400' : 'primary-button min-h-10 text-sm'} disabled:cursor-wait disabled:opacity-60`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

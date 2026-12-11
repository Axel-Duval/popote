import { useId } from "react"
import type { ReactNode } from "react"
import { Actions, Button, Dialog, H2, useModalDialog } from "../ui/index.ts"

// A modal question with two answers. Escape and the backdrop count as cancel; the safe answer has the initial focus.
export function ConfirmDialog({
  cancelLabel,
  children,
  confirmLabel,
  danger = false,
  onCancel,
  onConfirm,
  title
}: {
  readonly title: ReactNode
  readonly children?: ReactNode
  readonly confirmLabel: string
  readonly cancelLabel: string
  readonly danger?: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}) {
  const dialog = useModalDialog()
  const titleId = useId()
  return (
    <Dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <H2 id={titleId}>{title}</H2>
      {children}
      <Actions className="m-0 mt-4 justify-end">
        <Button data-autofocus onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </Actions>
    </Dialog>
  )
}

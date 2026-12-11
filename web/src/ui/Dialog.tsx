import { useEffect, useRef } from "react"
import type { ComponentProps, ReactNode, RefObject } from "react"
import { Icon } from "../components/Icon.tsx"
import { Button } from "./Button.tsx"
import { cx } from "./cx.ts"
import { H2 } from "./Heading.tsx"

// For a dialog that is open while it is mounted: opens it as a modal, focuses its `data-autofocus` element (React's
// autoFocus would run before showModal, which moves the focus again), and gives focus back to the opener on unmount.
export const useModalDialog = (): RefObject<HTMLDialogElement | null> => {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus()
    return () => opener?.focus()
  }, [])
  return dialog
}

// A native <dialog>: open it with ref.current.showModal() and listen to onClose.
export function Dialog({ className, ...props }: ComponentProps<"dialog">) {
  return (
    <dialog
      className={cx(
        "sticker w-[min(580px,calc(100vw_-_2rem))] rounded-[28px] px-[1.4rem] pt-[1.2rem] pb-[1.4rem] text-ink shadow-[0_8px_0_var(--line)]",
        "backdrop:bg-[rgb(47_27_61/45%)] print:hidden",
        className
      )}
      {...props}
    />
  )
}

// The title of a dialog (kept on one line) and its close button.
export function DialogHead({
  closeLabel,
  onClose,
  title,
  titleId
}: {
  readonly title: ReactNode
  readonly titleId: string
  readonly closeLabel: string
  readonly onClose: () => void
}) {
  return (
    <div className="mb-[0.4rem] flex items-center justify-between gap-4">
      <H2 id={titleId} className="m-0 truncate">
        {title}
      </H2>
      <Button aria-label={closeLabel} onClick={onClose}>
        <Icon name="close" />
      </Button>
    </div>
  )
}

import type { KeyboardEvent } from "react"
import { useEffect, useId, useRef, useState } from "react"
import { Button, cx } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"
import type { IconName } from "./Icon.tsx"

export interface ActionMenuItem {
  readonly label: string
  readonly icon: IconName
  readonly onSelect: () => void
  readonly danger?: boolean
}

export function ActionMenu({ items, label }: { readonly label: string; readonly items: ReadonlyArray<ActionMenuItem | "separator"> }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const menuId = useId()

  const entries = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    entries()[0]?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const all = entries()
    const index = all.indexOf(document.activeElement as HTMLButtonElement)
    const focusAt = (i: number) => all[(i + all.length) % all.length]?.focus()
    switch (event.key) {
      case "Escape":
        event.preventDefault()
        close()
        break
      case "Tab":
        setOpen(false)
        break
      case "ArrowDown":
        event.preventDefault()
        focusAt(index + 1)
        break
      case "ArrowUp":
        event.preventDefault()
        focusAt(index - 1)
        break
      case "Home":
        event.preventDefault()
        focusAt(0)
        break
      case "End":
        event.preventDefault()
        focusAt(-1)
        break
    }
  }

  return (
    <div className="relative" ref={root}>
      <Button
        ref={trigger}
        size="icon"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <Icon name="dots-horizontal" />
      </Button>
      {open && (
        <ul
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          className="sticker absolute top-[calc(100%_+_0.5rem)] right-0 z-20 m-0 w-max min-w-[200px] list-none rounded-card p-[0.4rem] shadow-sticker"
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) =>
            item === "separator" ? (
              <li key={index} role="separator" className="mx-2 my-[0.3rem] h-0 dashed-t" />
            ) : (
              <li key={item.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={cx(
                    "inline-flex min-h-[42px] w-full cursor-pointer items-center justify-start gap-[0.4rem] rounded-chip border-0 bg-surface px-[1.1rem] py-2 font-[family-name:inherit] text-[length:inherit] leading-[inherit] font-bold whitespace-nowrap",
                    item.danger === true
                      ? "text-red-d hover:bg-red-soft focus-visible:bg-red-soft"
                      : "text-ink hover:bg-yellow-soft focus-visible:bg-yellow-soft"
                  )}
                  onClick={() => {
                    // Focus goes back to the trigger first so dialogs opened by the action restore focus there.
                    close()
                    item.onSelect()
                  }}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </button>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  )
}

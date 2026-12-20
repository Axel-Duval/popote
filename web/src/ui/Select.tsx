import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent, ReactNode } from "react"
import { Icon } from "../components/Icon.tsx"
import { cx } from "./cx.ts"

export interface SelectOption<Value extends string> {
  readonly value: Value
  readonly label: ReactNode
}

interface SelectProps<Value extends string> {
  readonly value: Value
  readonly options: ReadonlyArray<SelectOption<Value>>
  readonly onChange: (value: Value) => void
  readonly className?: string
  readonly disabled?: boolean
}

// A drop-down list drawn by the app, because a native <select> cannot be themed in every browser. It follows the listbox
// pattern: the button opens the list, arrows/Home/End move, Enter or Space picks, Escape and a click outside close it.
// Put it in a <Field> to give it a label.
export function Select<Value extends string>({ value, options, onChange, className, disabled = false }: SelectProps<Value>) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()
  const selected = Math.max(
    options.findIndex((option) => option.value === value),
    0
  )

  useEffect(() => {
    if (open) list.current?.focus()
  }, [open])

  const show = () => {
    setActive(selected)
    setOpen(true)
  }
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const pick = (index: number) => {
    const option = options[index]
    if (option !== undefined) onChange(option.value)
    close()
  }

  const onButtonKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      show()
    }
  }

  const onListKey = (event: KeyboardEvent) => {
    const last = options.length - 1
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last
    }
    const move = moves[event.key]
    if (move !== undefined) {
      event.preventDefault()
      setActive(move)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      pick(active)
    } else if (event.key === "Escape") {
      event.preventDefault()
      close()
    } else if (event.key === "Tab") {
      setOpen(false)
    }
  }

  return (
    <span className={cx("relative block font-bold", className)}>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault()
          if (open) close()
          else show()
        }}
        onKeyDown={onButtonKey}
        className={cx(
          "flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-chip border-2 border-line bg-surface py-[0.55rem] pr-[0.7rem] pl-[1.1rem] text-left",
          "font-[family-name:inherit] text-[length:inherit] leading-[inherit] font-medium text-inherit",
          "hover:not-disabled:bg-yellow-soft focus:border-purple focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          open && "border-purple"
        )}
      >
        <span>{options[selected]?.label}</span>
        <Icon name={open ? "arrow-up" : "arrow-down"} />
      </button>
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${listId}-${active}`}
          onKeyDown={onListKey}
          onBlur={() => setOpen(false)}
          className="absolute top-full right-0 left-0 z-10 m-0 mt-[6px] flex list-none flex-col gap-1 rounded-chip border-2 border-line bg-surface p-[6px] shadow-[0_4px_0_var(--line)] outline-none"
        >
          {options.map((option, index) => (
            // The keyboard is handled by the listbox, which points at the active option (aria-activedescendant).
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              onMouseMove={() => setActive(index)}
              onClick={(event) => {
                event.preventDefault()
                pick(index)
              }}
              className={cx(
                "flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-[0.3rem]",
                index === active && "bg-yellow-soft",
                option.value === value && "bg-purple-soft text-purple-d"
              )}
            >
              {option.label}
              {option.value === value && <Icon name="check" className="size-[22px] text-purple" />}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

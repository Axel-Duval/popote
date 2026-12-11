import type { ComponentProps } from "react"
import { cx } from "./cx.ts"
import { PRESS } from "./press.ts"

// Clay chip: a soft tinted body with a lit top edge that behaves like a button. `active` presses it in and makes it solid.
// The colors are variables, so a chip (or its group) can be recolored: [--tint:...] [--edge:...] [--solid:...] [--deep:...].
const CHIP = [
  PRESS,
  "min-h-[40px] px-[1.1rem] py-[0.2rem] border-[color:var(--edge)] bg-[var(--tint)] text-ink",
  "[--tint:var(--surface)] [--edge:var(--line)] [--solid:var(--purple)] [--deep:var(--purple-d)] [--on-solid:#fff]",
  "[--rest:4px] [--shade:var(--edge)] [--lit:rgb(255_255_255/75%)]",
  "shadow-[inset_0_2px_0_var(--lit),0_var(--depth)_0_var(--shade)]",
  "hover:not-disabled:bg-yellow-soft hover:not-disabled:[--lit:transparent]"
].join(" ")

const ACTIVE = [
  "border-[color:var(--deep)] bg-[var(--solid)] text-[color:var(--on-solid)] [--shade:var(--deep)] [--rest:1px] [transform:translateY(3px)]",
  "shadow-[inset_0_3px_6px_rgb(0_0_0/22%),0_var(--depth)_0_var(--shade)]",
  "hover:not-disabled:[transform:translateY(3px)] hover:not-disabled:bg-[var(--solid)]"
].join(" ")

// A toggle: it sets aria-pressed from `active`.
export function Chip({ active = false, className, type = "button", ...props }: { readonly active?: boolean } & ComponentProps<"button">) {
  return <button type={type} aria-pressed={active} className={cx(CHIP, active && ACTIVE, className)} {...props} />
}

// One option of a single-choice group, drawn as a chip. It is a real radio input (keyboard arrows, form semantics) hidden
// behind its label; keep the options in a <fieldset> with a legend.
export function ChoiceChip({
  className,
  children,
  ...props
}: Omit<ComponentProps<"input">, "type" | "className"> & { readonly className?: string }) {
  return (
    <label
      className={cx(
        CHIP,
        props.checked === true && ACTIVE,
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-purple",
        className
      )}
    >
      <input type="radio" className="sr-only" {...props} />
      {children}
    </label>
  )
}

// The wrapping row of a set of chips.
export function ChipGroup({ className, ...props }: ComponentProps<"div">) {
  return <div role="group" className={cx("mb-4 flex flex-wrap gap-[0.45rem]", className)} {...props} />
}

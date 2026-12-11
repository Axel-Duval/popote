import type { ComponentProps } from "react"
import { Link } from "react-router-dom"
import { cx } from "./cx.ts"
import { PRESS } from "./press.ts"

type ButtonVariant = "default" | "primary" | "danger" | "ai"
type ButtonSize = "md" | "sm" | "icon"

const VARIANTS: Record<ButtonVariant, string> = {
  default: "border-line bg-surface text-ink [--shade:var(--line)] hover:not-disabled:bg-yellow-soft",
  primary:
    "border-orange-d bg-orange-d text-accent-ink [--shade:#9c3000] hover:not-disabled:border-[#c23c00] hover:not-disabled:bg-[#c23c00]",
  danger: "border-line bg-surface text-red-d [--shade:var(--line)] hover:not-disabled:bg-red-soft",
  ai: "border-purple-edge bg-purple-soft text-purple-d [--shade:var(--line)] hover:not-disabled:bg-[#e0cdee]"
}

const SIZES: Record<ButtonSize, string> = {
  md: "min-h-[42px] px-[1.1rem] py-2",
  sm: "min-h-[34px] px-[0.8rem] py-[0.2rem] text-[0.88rem] [--rest:0px]",
  icon: "min-h-[42px] w-[42px] p-0"
}

interface Look {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
}

// The classes of a button, for anything that is not a <button>: <label className={buttonClass()}>.
// m-0 and flex-row keep a label from taking the layout of a field (a column with a margin below).
export const buttonClass = ({ className, size = "md", variant = "default" }: Look & { readonly className?: string } = {}) =>
  cx(PRESS, "m-0 flex-row", VARIANTS[variant], SIZES[size], className)

// Defaults to type="button": say type="submit" for the submit button of a form.
export function Button({ className, size, type = "button", variant, ...props }: Look & ComponentProps<"button">) {
  return <button type={type} className={buttonClass({ className, size, variant })} {...props} />
}

// A router link that looks like a button.
export function ButtonLink({ className, size, variant, ...props }: Look & ComponentProps<typeof Link>) {
  return <Link className={buttonClass({ className, size, variant })} {...props} />
}

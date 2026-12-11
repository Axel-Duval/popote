import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

const CONTROL = [
  "min-h-[42px] w-full rounded-chip border-2 border-line bg-surface px-[0.85rem] py-[0.55rem] text-inherit",
  "font-[family-name:inherit] text-[length:inherit] leading-[inherit] font-medium",
  "placeholder:text-[#ad9bb6] focus:border-purple focus:outline-none"
].join(" ")

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(CONTROL, className)} {...props} />
}

// `autogrow` follows the content where the browser supports it; `rows` and the minimum height cover the rest.
export function Textarea({ autogrow = false, className, ...props }: { readonly autogrow?: boolean } & ComponentProps<"textarea">) {
  return <textarea className={cx(CONTROL, "resize-y", autogrow && "min-h-[5.2rem] [field-sizing:content]", className)} {...props} />
}

export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return <input type="checkbox" className={cx(CONTROL, "min-h-0 w-auto accent-green", className)} {...props} />
}

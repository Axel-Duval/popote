import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// A solid orange disc with a number, such as the number of a step. Place it with className.
export function NumberBadge({ className, size = "md", ...props }: { readonly size?: "md" | "lg" } & ComponentProps<"span">) {
  return (
    <span
      className={cx(
        "flex items-center justify-center rounded-full bg-orange-d font-black text-accent-ink",
        size === "md" ? "size-[30px] text-[0.9rem]" : "size-8 text-[0.95rem]",
        className
      )}
      {...props}
    />
  )
}

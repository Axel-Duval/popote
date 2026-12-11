import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// A piece of information with an icon, such as the time or the rating on a recipe card.
export function Fact({ className, ...props }: ComponentProps<"span">) {
  return <span className={cx("inline-flex items-center gap-[0.3rem]", className)} {...props} />
}

// A small rounded label, such as a tag. On paper it becomes an outlined label. `tone` holds its colors.
export function Pill({ className, tone = "bg-neutral text-neutral-ink", ...props }: { readonly tone?: string } & ComponentProps<"span">) {
  return (
    <span
      className={cx(
        "rounded-full px-[0.7rem] py-[0.05rem] text-[0.8rem] font-extrabold print:border print:border-[#ccc] print:bg-transparent print:text-inherit",
        tone,
        className
      )}
      {...props}
    />
  )
}

// A pill for a season: the same purple as a selected chip.
export function SeasonPill({ className, ...props }: ComponentProps<"span">) {
  return <Pill tone="bg-purple text-accent-ink shadow-[inset_0_-2px_0_rgb(0_0_0/14%)]" className={className} {...props} />
}

// The row that holds a recipe's pills.
export function PillRow({ className, ...props }: ComponentProps<"p">) {
  return <p className={cx("flex flex-wrap gap-[0.3rem]", className)} {...props} />
}

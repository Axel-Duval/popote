import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// Sizes and margins are part of the headings. A size that changes with the width is part of H1 (a smaller title on narrow
// screens): to override it, repeat the variant (`text-[2.3rem] narrow:text-[2.3rem]`), the merge only compares equal variants.
export function H1({ className, ...props }: ComponentProps<"h1">) {
  return (
    <h1
      className={cx("mt-[0.4rem] mb-[0.6rem] text-[2rem] leading-[1.15] font-black tracking-[-0.01em] narrow:text-[1.6rem]", className)}
      {...props}
    />
  )
}

export function H2({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cx("mt-0 mb-[0.6rem] text-[1.25rem] font-extrabold", className)} {...props} />
}

export function H3({ className, ...props }: ComponentProps<"h3">) {
  return <h3 className={cx("mt-[0.8rem] mb-[0.4rem] text-base font-extrabold", className)} {...props} />
}

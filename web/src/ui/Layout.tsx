import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

export function Banner({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cx("bg-yellow-soft px-4 py-2 text-center text-[0.9rem] font-bold text-[#6b4a00] print:hidden", className)} {...props} />
  )
}

// The centered column that holds a page.
export function PageContainer({ className, ...props }: ComponentProps<"main">) {
  return (
    <main
      className={cx("mx-auto max-w-[1200px] px-[max(1rem,env(safe-area-inset-left))] pt-5 pb-16 print:max-w-none print:p-0", className)}
      {...props}
    />
  )
}

// A row of buttons.
export function Actions({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("mb-[0.8rem] flex flex-wrap gap-2", className)} {...props} />
}

// A vertical list of rows (shares, accounts): no bullets, a gap between rows and a margin below.
export function ItemList({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cx("m-0 mb-[0.8rem] grid list-none gap-2 p-0", className)} {...props} />
}

// Form fields side by side, bottoms aligned. They wrap as the width shrinks; `compact` is three equal columns.
export function FieldRow({ className, compact = false, ...props }: { readonly compact?: boolean } & ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "grid gap-[0.8rem] [&>label]:justify-end",
        compact ? "grid-cols-3" : "grid-cols-[repeat(auto-fit,minmax(130px,1fr))]",
        className
      )}
      {...props}
    />
  )
}

// A tight group of small buttons at the end of a list row (move up, move down, remove). Its direct buttons are compact.
export function RowActions({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cx(
        "inline-flex flex-wrap gap-[0.3rem] [&>button]:min-h-[42px] [&>button]:px-[0.7rem] [&>button]:py-[0.3rem] [&>button]:[--rest:0px]",
        className
      )}
      {...props}
    />
  )
}

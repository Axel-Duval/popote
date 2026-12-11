import type { ComponentProps, ElementType } from "react"
import { cx } from "./cx.ts"

type PanelProps<Tag extends ElementType> = { readonly as?: Tag; readonly tone?: "default" | "ai" } & Omit<ComponentProps<Tag>, "as">

// A boxed section of a page: <Panel>, <Panel as="form" onSubmit>, <Panel as="details">. No margin: add one (mt-4) where it is used.
export function Panel<Tag extends ElementType = "section">({ as, className, tone = "default", ...props }: PanelProps<Tag>) {
  const Component: ElementType = as ?? "section"
  return (
    <Component
      className={cx("panel", tone === "ai" && "[--sticker-bg:var(--purple-soft)] [--sticker-border:var(--purple-edge)]", className)}
      {...props}
    />
  )
}

// The big card that holds a whole recipe (and its reviews). On paper it loses its frame.
export function Sheet<Tag extends ElementType = "article">({
  as,
  className,
  ...props
}: { readonly as?: Tag } & Omit<ComponentProps<Tag>, "as">) {
  const Component: ElementType = as ?? "article"
  return (
    <Component
      className={cx(
        "sticker mx-auto max-w-[1040px] rounded-[28px] px-[1.6rem] pt-[1.3rem] pb-[1.8rem] shadow-[0_6px_0_var(--line)]",
        "narrow:px-[1.1rem] narrow:pt-4 narrow:pb-[1.4rem] print:border-0 print:p-0 print:shadow-none",
        className
      )}
      {...props}
    />
  )
}

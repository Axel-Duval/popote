import type { ComponentProps } from "react"
import { NavLink } from "react-router-dom"
import type { NavLinkProps } from "react-router-dom"
import { cx } from "./cx.ts"

// Sticky bar with the brand on the left and the navigation on the right. On narrow screens it is a single compact row.
export function TopBar({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cx(
        "sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-line bg-bg px-[max(1rem,env(safe-area-inset-left))] py-[0.6rem] print:hidden",
        "narrow:flex-nowrap narrow:gap-2 narrow:py-[0.45rem]",
        className
      )}
      {...props}
    />
  )
}

export function TopBarNav({ className, ...props }: ComponentProps<"nav">) {
  return <nav className={cx("flex flex-wrap gap-[0.3rem] narrow:flex-nowrap narrow:gap-[0.2rem]", className)} {...props} />
}

type LinkProps = Omit<NavLinkProps, "className"> & { readonly className?: string }

// The link of the brand: it only holds the Brand component.
export function BrandLink({ className, ...props }: LinkProps) {
  return <NavLink className={cx("inline-flex items-center gap-[0.4rem] rounded-full text-orange-d no-underline", className)} {...props} />
}

// The logo and name of the app.
export function Brand() {
  return (
    <span className="inline-flex items-center gap-2 font-display text-[1.7rem] leading-none font-bold tracking-[0] text-orange-d narrow:text-[1.5rem]">
      <img src="/icons8-open-book-color-pixels-32.png" alt="" className="size-8 [image-rendering:pixelated]" width={32} height={32} />
      Popote
    </span>
  )
}

// A navigation pill, filled for the current page. On narrow screens it shrinks to its icon: hide the text with
// `narrow:sr-only` on the label.
export function TopBarLink({ className, ...props }: LinkProps) {
  return (
    <NavLink
      className={({ isActive }) =>
        cx(
          "inline-flex items-center gap-[0.4rem] rounded-full px-[0.95rem] py-[0.4rem] font-bold no-underline",
          "narrow:size-10 narrow:justify-center narrow:p-0 narrow:[&_[data-icon]]:size-6",
          isActive ? "bg-orange-d text-[#fff]" : "text-ink hover:bg-yellow-soft",
          className
        )
      }
      {...props}
    />
  )
}

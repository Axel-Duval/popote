import { Link as RouterLink } from "react-router-dom"
import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// A router link in the accent color. For a link that looks like a button, use ButtonLink.
export function Link({ className, ...props }: ComponentProps<typeof RouterLink>) {
  return <RouterLink className={cx("text-accent print:text-inherit", className)} {...props} />
}

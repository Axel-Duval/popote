import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

export function Fieldset({ className, ...props }: ComponentProps<"fieldset">) {
  return (
    <fieldset
      className={cx("mx-0 mt-0 mb-4 rounded-card border-2 border-line bg-surface px-[1.1rem] pt-[0.8rem] pb-[1.1rem]", className)}
      {...props}
    />
  )
}

export function Legend({ className, ...props }: ComponentProps<"legend">) {
  return <legend className={cx("px-[0.6rem] font-black text-purple-d", className)} {...props} />
}

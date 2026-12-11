import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// A row of boxed figures (dl > div > dt + dd): <Stats><Stat><StatLabel>Prep</StatLabel><StatValue>10 min</StatValue></Stat></Stats>
export function Stats({ className, ...props }: ComponentProps<"dl">) {
  return <dl className={cx("m-0 mb-[1.2rem] flex flex-wrap gap-[0.6rem]", className)} {...props} />
}

export function Stat({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "min-w-[112px] rounded-[18px] bg-neutral px-4 py-[0.55rem] print:border print:border-[#ccc] print:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

export function StatLabel({ className, ...props }: ComponentProps<"dt">) {
  return <dt className={cx("text-[0.74rem] font-extrabold tracking-[0.06em] text-muted uppercase", className)} {...props} />
}

export function StatValue({ className, ...props }: ComponentProps<"dd">) {
  return <dd className={cx("m-0 text-[1.1rem] font-black", className)} {...props} />
}

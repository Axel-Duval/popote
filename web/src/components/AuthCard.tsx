import type { FormEventHandler, ReactNode } from "react"
import { H1 } from "../ui/index.ts"

const CARD = "sticker mx-auto mt-[7vh] mb-0 max-w-[420px] rounded-[30px] px-[1.6rem] pt-[1.4rem] pb-[1.8rem] shadow-[0_6px_0_var(--line)]"

// The centered card of the sign-in screens. It is a form when it has a submit handler.
export function AuthCard({ onSubmit, children }: { readonly onSubmit?: FormEventHandler; readonly children: ReactNode }) {
  return onSubmit === undefined ? (
    <div className={CARD}>{children}</div>
  ) : (
    <form className={CARD} onSubmit={onSubmit}>
      {children}
    </form>
  )
}

export function AuthTitle({ children }: { readonly children: ReactNode }) {
  return <H1 className="text-center font-display text-[2.3rem] font-bold text-orange-d narrow:text-[2.3rem]">{children}</H1>
}

// The app's logo at the top of the sign-in screens.
export function AuthLogo() {
  return (
    <img
      src="/icons8-open-book-color-pixels-96.png"
      alt=""
      width={96}
      height={96}
      className="mx-auto mt-[0.4rem] mb-[0.2rem] block size-24 [image-rendering:pixelated]"
    />
  )
}

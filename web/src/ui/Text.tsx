import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// Secondary text: a hint under a field, a muted aside. A paragraph, or inline with as="span" / as="em"; as="figcaption" for a caption.
export function Hint({ as: Tag = "p", className, ...props }: { readonly as?: "p" | "span" | "em" | "figcaption" } & ComponentProps<"p">) {
  return <Tag className={cx("text-[0.88rem] font-medium text-muted", className)} {...props} />
}

export function ErrorText({ className, ...props }: ComponentProps<"p">) {
  return <p className={cx("font-extrabold text-red-d", className)} {...props} />
}

export function Notice({ className, ...props }: ComponentProps<"p">) {
  return <p className={cx("font-extrabold text-green-d", className)} {...props} />
}

// A centered message for a page or a list with nothing to show. A div holds an illustration, paragraphs and a link;
// as="p" is for a single line (it keeps the margins of a paragraph).
export function Empty({ as: Tag = "div", className, ...props }: { readonly as?: "div" | "p" } & ComponentProps<"div">) {
  return <Tag className={cx("flex flex-col items-center gap-[0.8rem] px-4 py-12 text-center font-bold text-muted", className)} {...props} />
}

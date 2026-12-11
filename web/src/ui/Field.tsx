import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

// A label wrapping its control: <Field>Title<Input /></Field>. `inline` puts the control beside the text (a checkbox).
// For a label that looks like a button, use buttonClass() instead.
export function Field({ className, inline = false, ...props }: { readonly inline?: boolean } & ComponentProps<"label">) {
  return (
    <label
      className={cx(
        "mb-[0.8rem] flex flex-col gap-1 text-[0.92rem] font-extrabold",
        inline && "m-0 flex-row items-center gap-2 font-bold whitespace-nowrap",
        className
      )}
      {...props}
    />
  )
}

// A label that sits apart from its control (linked with htmlFor/id): <FieldGroup><LabelLine><Field htmlFor>...</Field> action</LabelLine><Input /></FieldGroup>
export function FieldGroup({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("mb-[0.8rem] flex flex-col gap-1", className)} {...props} />
}

// A row with something on the left (a label, a heading) and an action on the right. A Field directly inside it becomes a line.
export function LabelLine({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-center justify-between gap-[0.6rem] [&>label]:m-0 [&>label]:flex-row [&>label]:flex-wrap [&>label]:items-baseline [&>label]:gap-2",
        className
      )}
      {...props}
    />
  )
}

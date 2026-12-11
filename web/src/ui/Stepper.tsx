import { Icon } from "../components/Icon.tsx"
import { Button } from "./Button.tsx"
import { cx } from "./cx.ts"

// A number with a minus and a plus button around it, such as a number of servings. "sm" is the compact one, "lg" is for
// cook mode: it takes its text size from the parent. The buttons are hidden on paper.
export function Stepper({
  className,
  decreaseLabel,
  increaseLabel,
  max = 1000,
  min = 1,
  onChange,
  size = "sm",
  value
}: {
  readonly value: number
  readonly onChange: (value: number) => void
  readonly decreaseLabel: string
  readonly increaseLabel: string
  readonly min?: number
  readonly max?: number
  readonly size?: "sm" | "lg"
  readonly className?: string
}) {
  const button = size === "sm" ? "min-h-8 w-8 p-0 [--rest:0px]" : "min-h-14 w-14 p-0 text-[1.6rem]"
  const icon = size === "sm" ? undefined : "size-11"
  return (
    <div className={cx("flex items-center", size === "sm" ? "gap-2" : "gap-4", className)}>
      <Button className={cx(button, "print:hidden")} aria-label={decreaseLabel} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Icon name="minus" className={icon} />
      </Button>
      <strong aria-live="polite">{value}</strong>
      <Button className={cx(button, "print:hidden")} aria-label={increaseLabel} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" className={icon} />
      </Button>
    </div>
  )
}

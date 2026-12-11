import { clsx } from "clsx"
import type { ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Two utilities that set the same property on one element are resolved by stylesheet order, not by class order.
// cx drops the earlier one, so a `className` passed to a component always overrides the component's own classes.
// The custom tokens of the @theme block in styles.css are declared here so they conflict like the built-in ones.
// A font size does not carry a line height here (text-[0.88rem] sets the size only), so it must not drop a leading-* class.
const merge = extendTailwindMerge({
  extend: { theme: { radius: ["card", "chip"], shadow: ["sticker"], font: ["display"] } },
  override: { conflictingClassGroups: { "font-size": [] } }
})

export const cx = (...inputs: ReadonlyArray<ClassValue>): string => merge(clsx(inputs))

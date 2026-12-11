// The pressable look shared by Button and Chip: a rim shadow (--depth, in the --shade color) that the element sinks into.
// Resting depth is --rest. Hover is a half press, click a full press, disabled flattens it. Colors come from the caller.
export const PRESS = [
  "inline-flex cursor-pointer items-center justify-center gap-[0.4rem] rounded-full border-2 no-underline",
  "font-[family-name:inherit] text-[length:inherit] leading-[inherit] font-bold",
  "[--rest:3px] [--depth:var(--rest)] shadow-[0_var(--depth)_0_var(--shade)]",
  "[transition:transform_0.08s_ease,box-shadow_0.08s_ease]",
  "hover:not-disabled:[transform:translateY(1px)] hover:not-disabled:[--depth:max(var(--rest)_-_1px,0px)]",
  "active:not-disabled:[transform:translateY(3px)] active:not-disabled:[--depth:0px]",
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:[--rest:0px]"
].join(" ")

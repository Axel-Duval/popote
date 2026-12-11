import { cx } from "../ui/cx.ts"

// Each class is written in full on purpose: the Tailwind plugin only generates the icons whose class it can read in the
// source. "memory" is the Memory icon set (https://pictogrammers.com/library/memory/), "popote" is web/src/icons.
const ICONS = {
  "arrow-down": "icon-[memory--arrow-down]",
  "arrow-left": "icon-[memory--arrow-left]",
  "arrow-right": "icon-[memory--arrow-right]",
  "arrow-up": "icon-[memory--arrow-up]",
  book: "icon-[memory--book]",
  "bag-personal": "icon-[memory--bag-personal]",
  check: "icon-[memory--check]",
  clipboard: "icon-[memory--clipboard]",
  clock: "icon-[memory--clock]",
  close: "icon-[memory--close]",
  download: "icon-[memory--download]",
  file: "icon-[memory--file]",
  fire: "icon-[memory--fire]",
  "floppy-disk": "icon-[memory--floppy-disk]",
  heart: "icon-[memory--heart]",
  image: "icon-[memory--image]",
  lightbulb: "icon-[memory--lightbulb]",
  lock: "icon-[memory--lock]",
  login: "icon-[memory--login]",
  logout: "icon-[memory--logout]",
  minus: "icon-[memory--minus]",
  notebook: "icon-[memory--notebook]",
  paperclip: "icon-[memory--paperclip]",
  pencil: "icon-[memory--pencil]",
  plus: "icon-[memory--plus]",
  "rotate-counterclockwise": "icon-[memory--rotate-counterclockwise]",
  search: "icon-[memory--search]",
  toolbox: "icon-[memory--toolbox]",
  trash: "icon-[memory--trash]",
  upload: "icon-[memory--upload]",
  account: "icon-[memory--account]",
  "heart-fill": "icon-[popote--heart-fill]",
  dice: "icon-[popote--dice]",
  "dots-horizontal": "icon-[popote--dots-horizontal]"
} as const

export type IconName = keyof typeof ICONS

// Memory icons are drawn on a 22px pixel grid: keep sizes at whole multiples of it to stay crisp (size-11 is 44px).
export function Icon({ className, name }: { readonly name: IconName; readonly className?: string }) {
  return <span data-icon className={cx("block size-[22px] flex-none", ICONS[name], className)} aria-hidden="true" />
}

import { useEffect, useState } from "react"
import { useI18n } from "../i18n/index.tsx"
import { cx } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"

const format = (ms: number) => {
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const seconds = total % 60
  const mmss = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
  return hours > 0 ? `${hours}:${mmss}` : mmss
}

// Counts up from the moment `started` becomes true; freezes while `finished` and resets when `started` goes back to false.
export function CookTimer({ finished, started }: { readonly started: boolean; readonly finished: boolean }) {
  const { t } = useI18n()
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [frozenAt, setFrozenAt] = useState<number | null>(null)

  useEffect(() => {
    setStartedAt((current) => (started ? (current ?? Date.now()) : null))
  }, [started])

  useEffect(() => {
    if (finished) setFrozenAt((current) => current ?? Date.now())
    else setFrozenAt(null)
  }, [finished])

  const ticking = startedAt !== null && !finished
  useEffect(() => {
    if (!ticking) return
    const tick = () => setNow(Date.now())
    tick()
    const interval = setInterval(tick, 500)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [ticking])

  const end = frozenAt ?? now
  const elapsed = startedAt === null ? 0 : Math.max(0, end - startedAt)
  return (
    <div
      className={cx(
        "flex items-center justify-center gap-2 border-b-[3px] border-line bg-bg px-[1.2rem] py-[0.4rem] font-black",
        startedAt === null && "opacity-50"
      )}
      role="timer"
      aria-label={t("cook.timer")}
    >
      <Icon name="clock" />
      <strong className="text-[1.8rem] tabular-nums">{format(elapsed)}</strong>
    </div>
  )
}

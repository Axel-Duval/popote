import type { AiUsageReport, TokenCount } from "@shared/ai.ts"
import { useEffect, useState } from "react"
import { api } from "../lib/api.ts"
import { dateFormat, numberFormat, useI18n } from "../i18n/index.tsx"
import { errorMessage } from "../lib/util.ts"
import { Button, ErrorText, H3, Hint, LabelLine, Stat, StatLabel, Stats, StatValue } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"

const CELL = "dashed-b px-[0.4rem] py-[0.35rem]"
const HEAD = `${CELL} text-[0.74rem] font-bold tracking-[0.06em] text-muted uppercase`

const tokens = (count: Pick<TokenCount, "inputTokens" | "outputTokens">) => count.inputTokens + count.outputTokens

// Formatters are built at render time so they follow the current language.
const useFormats = () => {
  const { t } = useI18n()
  const integer = numberFormat()
  const thousands = numberFormat({ maximumFractionDigits: 1 })
  // Token counts in thousands ("k"); amounts too small to round to 0.1 stay visible as "< 0.1".
  const kilo = (value: number) => (value === 0 ? "0" : value < 50 ? `< ${thousands.format(0.1)}` : thousands.format(value / 1000))
  const day = dateFormat({ day: "numeric", month: "short", timeZone: "UTC" })
  return { t, integer, kilo, day }
}

function Period({ count, label }: { readonly label: string; readonly count: TokenCount }) {
  const { t, kilo } = useFormats()
  return (
    <Stat className="flex-[1_1_180px]">
      <StatLabel>{label}</StatLabel>
      <StatValue>
        {kilo(tokens(count))} <Hint as="span">{t("settings.usage.kTokens")}</Hint>
      </StatValue>
      <StatValue className="text-[0.8rem] font-semibold text-muted">
        {t("settings.usage.detail", {
          calls: t("settings.usage.calls", { count: count.calls }),
          input: kilo(count.inputTokens),
          output: kilo(count.outputTokens)
        })}
      </StatValue>
    </Stat>
  )
}

function Breakdown({ rows, title }: { readonly title: string; readonly rows: ReadonlyArray<{ readonly label: string } & TokenCount> }) {
  const { t, integer, kilo } = useFormats()
  return (
    <table className="w-full border-collapse text-[0.92rem]">
      <caption className="mb-[0.3rem] text-left font-extrabold">{title}</caption>
      <thead>
        <tr>
          <td className={HEAD}></td>
          <th scope="col" className={`${HEAD} text-right`}>
            {t("settings.usage.callsColumn")}
          </th>
          <th scope="col" className={`${HEAD} text-right`}>
            {t("settings.usage.kTokens")}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <th scope="row" className={`${CELL} text-left font-bold`}>
              {row.label}
            </th>
            <td className={`${CELL} text-right`}>{integer.format(row.calls)}</td>
            <td className={`${CELL} text-right`}>{kilo(tokens(row))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// Daily bars over the last 30 days, missing days included so gaps stay visible.
function DailyBars({ days }: { readonly days: AiUsageReport["days"] }) {
  const { t, kilo, day } = useFormats()
  const [today] = useState(Date.now)
  const byDate = new Map(days.map((entry) => [entry.date, entry]))
  const series = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(today - (29 - index) * 86_400_000).toISOString().slice(0, 10)
    const entry = byDate.get(date)
    return { date, total: entry === undefined ? 0 : tokens(entry), calls: entry?.calls ?? 0 }
  })
  const max = Math.max(1, ...series.map((entry) => entry.total))
  return (
    <figure className="m-0 mb-4">
      <div
        className="flex h-[90px] items-end gap-[3px] rounded-chip bg-neutral p-[0.4rem]"
        role="img"
        aria-label={t("settings.usage.chartLabel")}
      >
        {series.map((entry) => (
          <span
            key={entry.date}
            className="min-w-0 flex-1 rounded-t-[3px] bg-orange-d"
            style={{ height: `${Math.max(entry.total > 0 ? 4 : 0, (entry.total / max) * 100)}%` }}
            title={t("settings.usage.barTitle", {
              date: day.format(new Date(entry.date)),
              tokens: kilo(entry.total),
              calls: t("settings.usage.calls", { count: entry.calls })
            })}
          />
        ))}
      </div>
      <Hint as="figcaption" className="mt-[0.3rem] flex justify-between">
        <span>{day.format(new Date(series[0]!.date))}</span>
        <span>{t("settings.usage.chartCaption")}</span>
        <span>{day.format(new Date(series[29]!.date))}</span>
      </Hint>
    </figure>
  )
}

export function AiUsagePanel() {
  const { t } = useI18n()
  const [report, setReport] = useState<AiUsageReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api.ai.usage().then(
      (result) => !cancelled && setReport(result),
      (cause) => !cancelled && setError(errorMessage(cause))
    )
    return () => {
      cancelled = true
    }
  }, [attempt])

  return (
    <div className="mt-[1.2rem] dashed-t pt-[0.8rem]">
      <LabelLine>
        <H3 className="m-0">{t("settings.usage.title")}</H3>
        <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
          <Icon name="rotate-counterclockwise" />
          {t("settings.usage.refresh")}
        </Button>
      </LabelLine>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      {report === null && error === null && <Hint>{t("common.loading")}</Hint>}
      {report !== null && (
        <>
          <Stats className="mt-[0.6rem] mb-4">
            <Period label={t("settings.usage.lastDay")} count={report.lastDay} />
            <Period label={t("settings.usage.lastMonth")} count={report.lastMonth} />
            <Period label={t("settings.usage.total")} count={report.total} />
          </Stats>
          {report.lastMonth.calls === 0 ? (
            <Hint>{t("settings.usage.none")}</Hint>
          ) : (
            <>
              <DailyBars days={report.days} />
              <div className="mb-[0.6rem] grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
                <Breakdown
                  title={t("settings.usage.byFeature")}
                  rows={report.byFeature.map((row) => ({ ...row, label: t(`settings.usage.feature.${row.feature}`) }))}
                />
                <Breakdown
                  title={t("settings.usage.byUser")}
                  rows={report.byUser.map((row) => ({ ...row, label: row.displayName ?? t("settings.usage.formerAccount") }))}
                />
              </div>
            </>
          )}
          <Hint>{t("settings.usage.footnote")}</Hint>
        </>
      )}
    </div>
  )
}

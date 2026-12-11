import { LOCALES } from "@shared/locale.ts"
import { useI18n } from "../i18n/index.tsx"
import { ChoiceChip, cx } from "../ui/index.ts"

export function LanguagePicker({ className }: { readonly className?: string }) {
  const { locale, setLocale, t } = useI18n()
  return (
    <fieldset className={cx("m-0 mb-[0.8rem] flex min-w-0 flex-col gap-2 border-0 p-0", className)}>
      <legend className="mb-2 p-0 text-[0.92rem] font-extrabold">{t("common.language")}</legend>
      <div className="flex flex-wrap gap-[0.45rem]">
        {LOCALES.map((value) => (
          <ChoiceChip key={value} name="locale" value={value} checked={locale === value} onChange={() => setLocale(value)}>
            {t(`common.language.${value}`)}
          </ChoiceChip>
        ))}
      </div>
    </fieldset>
  )
}

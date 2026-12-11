export const LOCALES = ["fr", "en"] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = "fr"

// BCP 47 tag used for number and date formats.
export const LOCALE_TAGS: Record<Locale, string> = {
  fr: "fr-FR",
  en: "en-GB"
}

// English name of the language, used in AI prompts.
export const LOCALE_NAMES: Record<Locale, string> = {
  fr: "French",
  en: "English"
}

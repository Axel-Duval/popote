import { DEFAULT_LOCALE, LOCALE_TAGS, LOCALES } from "@shared/locale.ts"
import type { Locale } from "@shared/locale.ts"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { en } from "./messages/en/index.ts"
import { fr } from "./messages/fr/index.ts"
import type { MessageKey } from "./messages/fr/index.ts"

export type { Locale, MessageKey }
export type Params = Readonly<Record<string, string | number>>

const STORAGE_KEY = "popote.locale"

const dictionaries: Record<Locale, Record<string, string | { readonly one: string; readonly other: string }>> = { fr, en }

const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale)

const detectLocale = (): Locale => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isLocale(stored)) return stored
  } catch {
    // Storage unavailable: fall back to the browser language.
  }
  const preferred = typeof navigator === "undefined" ? DEFAULT_LOCALE : navigator.language
  return preferred.toLowerCase().startsWith("fr") ? "fr" : "en"
}

// Current language, readable outside React (formats, error messages). The provider updates it and re-renders the tree.
let current: Locale = detectLocale()

export const getLocale = (): Locale => current

export const isMessageKey = (key: string): key is MessageKey => key in fr

// Building an Intl object is far costlier than using one, and the lists format hundreds of values: each is built once per
// language (and options) and reused.
const memo = <Options extends object | undefined, T>(make: (locale: Locale, options: Options) => T) => {
  const cache = new Map<string, T>()
  return (locale: Locale, options: Options): T => {
    const key = `${locale}|${JSON.stringify(options)}`
    let value = cache.get(key)
    if (value === undefined) {
      value = make(locale, options)
      cache.set(key, value)
    }
    return value
  }
}

const pluralRules = memo<undefined, Intl.PluralRules>((locale) => new Intl.PluralRules(LOCALE_TAGS[locale]))
const dateFormats = memo((locale, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE_TAGS[locale], options))
const numberFormats = memo((locale, options: Intl.NumberFormatOptions | undefined) => new Intl.NumberFormat(LOCALE_TAGS[locale], options))

export const translate = (key: MessageKey, params?: Params): string => {
  const entry = dictionaries[current][key] ?? dictionaries[DEFAULT_LOCALE][key] ?? key
  const template =
    typeof entry === "string"
      ? entry
      : entry[pluralRules(current, undefined).select(Number(params?.count ?? 0)) === "one" ? "one" : "other"]
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

export const dateFormat = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => dateFormats(current, options)

export const numberFormat = (options?: Intl.NumberFormatOptions): Intl.NumberFormat => numberFormats(current, options)

interface I18nApi {
  readonly locale: Locale
  readonly setLocale: (locale: Locale) => void
  readonly t: (key: MessageKey, params?: Params) => string
}

const I18nContext = createContext<I18nApi | null>(null)

export function I18nProvider({ children }: { readonly children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(current)

  const setLocale = useCallback((next: Locale) => {
    current = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // The choice will not be remembered but stays valid for this session.
    }
    setLocaleState(next)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // `t` changes with the language, which re-renders the components that use it.
  const value = useMemo<I18nApi>(() => ({ locale, setLocale, t: (key, params) => translate(key, params) }), [locale, setLocale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export const useI18n = (): I18nApi => {
  const value = useContext(I18nContext)
  if (value === null) throw new Error("I18nProvider missing")
  return value
}

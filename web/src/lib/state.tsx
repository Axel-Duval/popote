import type { Recipe } from "@shared/recipes.ts"
import type { User } from "@shared/users.ts"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { api, ApiError, onSessionExpired } from "./api.ts"
import { CLEAR_API_CACHE } from "./cache-matcher.ts"
import { createReloader } from "./reloader.ts"
import { getLocale, translate } from "../i18n/index.tsx"

type SessionState =
  | { readonly status: "loading" }
  | { readonly status: "unreachable" }
  | { readonly status: "setup" }
  | { readonly status: "anonymous" }
  // `expired`: the server dropped the session while the app was open. The app stays mounted, so nothing in progress is
  // lost, and asks to sign in again on top of it.
  | { readonly status: "ready"; readonly user: User; readonly expired: boolean }

interface SessionApi {
  readonly state: SessionState
  readonly signedIn: (user: User) => void
  readonly signOut: () => Promise<void>
  readonly retry: () => void
}

const SessionContext = createContext<SessionApi | null>(null)

export const useSession = (): SessionApi => {
  const value = useContext(SessionContext)
  if (value === null) throw new Error("SessionProvider missing")
  return value
}

export const useUser = (): User => {
  const { state } = useSession()
  if (state.status !== "ready") throw new Error("Not signed in")
  return state.user
}

export function SessionProvider({ children }: { readonly children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    const resolve = async (): Promise<SessionState> => {
      try {
        return { status: "ready", user: await api.session.me(), expired: false }
      } catch (error) {
        // Only a refusal means nobody is signed in: a server error or an unreachable server says nothing about the session.
        if (!(error instanceof ApiError) || error.status !== 401) return { status: "unreachable" }
        try {
          const { needsSetup } = await api.auth.status()
          return { status: needsSetup ? "setup" : "anonymous" }
        } catch {
          return { status: "unreachable" }
        }
      }
    }
    void resolve().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [attempt])

  useEffect(() => onSessionExpired(() => setState((current) => (current.status === "ready" ? { ...current, expired: true } : current))), [])

  const signedIn = useCallback((user: User) => setState({ status: "ready", user, expired: false }), [])
  const signOut = useCallback(async () => {
    try {
      await api.session.logout()
    } catch {
      // Unreachable server: the local session is still dropped and the cookie expires on its own.
    }
    // Cached household data must not outlive the session on a shared device.
    navigator.serviceWorker?.controller?.postMessage(CLEAR_API_CACHE)
    setState({ status: "anonymous" })
  }, [])
  const retry = useCallback(() => {
    setState({ status: "loading" })
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ state, signedIn, signOut, retry }), [state, signedIn, signOut, retry])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

interface RecipesApi {
  readonly recipes: ReadonlyArray<Recipe> | null
  readonly error: string | null
  readonly reload: () => Promise<void>
  readonly upsert: (recipe: Recipe) => void
  readonly drop: (id: string) => void
}

const RecipesContext = createContext<RecipesApi | null>(null)

export const useRecipes = (): RecipesApi => {
  const value = useContext(RecipesContext)
  if (value === null) throw new Error("RecipesProvider missing")
  return value
}

const byTitle = (a: Recipe, b: Recipe) => a.title.localeCompare(b.title, getLocale())

export function RecipesProvider({ children }: { readonly children: ReactNode }) {
  const [recipes, setRecipes] = useState<ReadonlyArray<Recipe> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [{ reload, changed }] = useState(() =>
    createReloader({
      load: () => api.recipes.list(),
      apply: (list) => {
        setRecipes(list)
        setError(null)
      },
      fail: (cause) => setError(cause instanceof Error ? cause.message : translate("errors.unexpected"))
    })
  )

  useEffect(() => {
    void reload()
    // Other household members may have changed recipes while the tab was in the background.
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void reload()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [reload])

  const upsert = useCallback(
    (recipe: Recipe) => {
      changed()
      setRecipes((current) => [...(current ?? []).filter((r) => r.id !== recipe.id), recipe].sort(byTitle))
    },
    [changed]
  )
  const drop = useCallback(
    (id: string) => {
      changed()
      setRecipes((current) => (current ?? []).filter((r) => r.id !== id))
    },
    [changed]
  )

  const value = useMemo(() => ({ recipes, error, reload, upsert, drop }), [recipes, error, reload, upsert, drop])
  return <RecipesContext.Provider value={value}>{children}</RecipesContext.Provider>
}

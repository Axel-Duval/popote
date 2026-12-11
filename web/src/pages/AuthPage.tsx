import { useState } from "react"
import { Icon } from "../components/Icon.tsx"
import type { FormEvent } from "react"
import { AuthCard, AuthTitle } from "../components/AuthCard.tsx"
import { LanguagePicker } from "../components/LanguagePicker.tsx"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { useSession } from "../lib/state.tsx"
import { errorMessage } from "../lib/util.ts"
import { Button, ErrorText, Field, Hint, Input } from "../ui/index.ts"

export function AuthPage({ mode }: { readonly mode: "login" | "setup" }) {
  const { signedIn } = useSession()
  const { t } = useI18n()
  const [username, setUsername] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const name = username.trim().toLowerCase()
      signedIn(
        mode === "setup"
          ? await api.auth.setup({ payload: { username: name, displayName: displayName.trim(), password } })
          : await api.auth.login({ payload: { username: name, password } })
      )
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard onSubmit={submit}>
      <img
        src="/icons8-open-book-color-pixels-96.png"
        alt=""
        width={96}
        height={96}
        className="mx-auto mt-[0.4rem] mb-[0.2rem] block size-24 [image-rendering:pixelated]"
      />
      <AuthTitle>Popote</AuthTitle>
      <Hint className="text-center">{mode === "setup" ? t("auth.setup.intro") : t("auth.login.intro")}</Hint>
      <Field>
        {t("auth.username")}
        <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
      </Field>
      {mode === "setup" && (
        <Field>
          {t("auth.displayName")}
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={60} />
        </Field>
      )}
      <Field>
        {t("auth.password")}
        <Input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "setup" ? "new-password" : "current-password"}
          minLength={mode === "setup" ? 8 : undefined}
          required
        />
      </Field>
      {mode === "setup" && <Hint className="text-center">{t("auth.setup.hint")}</Hint>}
      {error !== null && (
        <ErrorText className="text-center" role="alert">
          {error}
        </ErrorText>
      )}
      <Button type="submit" variant="primary" className="min-h-12 w-full" disabled={busy}>
        {mode === "setup" ? <Icon name="check" /> : <Icon name="login" />}
        {mode === "setup" ? t("auth.setup.submit") : t("auth.login.submit")}
      </Button>
      <LanguagePicker className="mt-[0.9rem]" />
    </AuthCard>
  )
}

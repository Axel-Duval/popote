import type { User } from "@shared/users.ts"
import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { useSession } from "../lib/state.tsx"
import { errorMessage } from "../lib/util.ts"
import { Actions, Button, Dialog, ErrorText, Field, H2, Hint, Input, useModalDialog } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"

// Shown over the app when the server dropped the session: signing in again as the same person keeps the pages, drafts
// and filters as they are. It cannot be dismissed, only answered or left by signing out.
export function SessionExpiredDialog({ user }: { readonly user: User }) {
  const { t } = useI18n()
  const { signedIn, signOut } = useSession()
  const dialog = useModalDialog()
  const titleId = useId()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      signedIn(await api.auth.login({ payload: { username: user.username, password } }))
    } catch (cause) {
      setError(errorMessage(cause))
      setBusy(false)
    }
  }

  return (
    <Dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => event.preventDefault()}>
      <form onSubmit={submit}>
        <H2 id={titleId}>{t("auth.expired.title")}</H2>
        <Hint>{t("auth.expired.body")}</Hint>
        <Field>
          {t("auth.username")}
          <Input value={user.username} readOnly autoComplete="username" />
        </Field>
        <Field>
          {t("auth.password")}
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            data-autofocus
          />
        </Field>
        {error !== null && <ErrorText role="alert">{error}</ErrorText>}
        <Actions className="m-0 justify-end">
          <Button onClick={() => void signOut()}>
            <Icon name="logout" />
            {t("auth.expired.signOut")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            <Icon name="login" />
            {t("auth.login.submit")}
          </Button>
        </Actions>
      </form>
    </Dialog>
  )
}

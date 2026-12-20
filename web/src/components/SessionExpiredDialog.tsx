import type { User } from "@shared/users.ts"
import { useCallback, useEffect, useId } from "react"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { onSignedInElsewhere, openSignInPopup, signInUrl } from "../lib/signIn.ts"
import { useSession } from "../lib/state.tsx"
import { Actions, Button, Dialog, H2, Hint, useModalDialog } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"

// Shown over the app when the server dropped the session: signing in again as the same person keeps the pages, drafts
// and filters as they are. It cannot be dismissed, only answered or left by signing out.
//
// The provider opens in a popup so this page stays as it is. The session is checked again when the popup reports
// success and whenever this window gets the focus back, since a provider may cut the popup off from its opener.
export function SessionExpiredDialog({ user }: { readonly user: User }) {
  const { t } = useI18n()
  const { signedIn, signOut } = useSession()
  const dialog = useModalDialog()
  const titleId = useId()

  const check = useCallback(async () => {
    try {
      const current = await api.session.me()
      // Someone else signed in: what is on screen belongs to the previous person, so the app starts over.
      if (current.id === user.id) signedIn(current)
      else window.location.assign("/")
    } catch {
      // Still signed out, or offline: the dialog stays.
    }
  }, [signedIn, user.id])

  useEffect(() => {
    const stop = onSignedInElsewhere(() => void check())
    const onFocus = () => void check()
    window.addEventListener("focus", onFocus)
    return () => {
      stop()
      window.removeEventListener("focus", onFocus)
    }
  }, [check])

  const signIn = () => {
    // Without a popup, the whole page goes to the provider and comes back here, losing what was not saved.
    if (!openSignInPopup()) window.location.assign(signInUrl(`${window.location.pathname}${window.location.search}`))
  }

  return (
    <Dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => event.preventDefault()}>
      <H2 id={titleId}>{t("auth.expired.title")}</H2>
      <Hint>{t("auth.expired.body", { name: user.displayName })}</Hint>
      <Actions className="m-0 justify-end">
        <Button onClick={() => void signOut()}>
          <Icon name="logout" />
          {t("auth.expired.signOut")}
        </Button>
        <Button variant="primary" onClick={signIn} data-autofocus>
          <Icon name="login" />
          {t("auth.login.submit")}
        </Button>
      </Actions>
    </Dialog>
  )
}

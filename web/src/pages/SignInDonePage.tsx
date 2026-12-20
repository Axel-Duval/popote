import { useEffect } from "react"
import { AuthCard, AuthLogo, AuthTitle } from "../components/AuthCard.tsx"
import { useI18n } from "../i18n/index.tsx"
import { announceSignedIn } from "../lib/signIn.ts"
import { ButtonLink, Hint } from "../ui/index.ts"

// Where the sign-in popup lands once the provider let the person in: it tells the page that opened it and closes. A
// browser may refuse to close it (the provider cut it off from its opener), so it also says what to do.
export function SignInDonePage() {
  const { t } = useI18n()
  useEffect(() => {
    announceSignedIn()
    window.close()
  }, [])
  return (
    <AuthCard>
      <AuthLogo />
      <AuthTitle>Popote</AuthTitle>
      <Hint className="text-center">{t("auth.done.body")}</Hint>
      <ButtonLink to="/" className="w-full">
        {t("auth.done.open")}
      </ButtonLink>
    </AuthCard>
  )
}

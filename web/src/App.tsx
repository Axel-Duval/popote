import { Suspense, useEffect, useLayoutEffect } from "react"
import type { ReactNode } from "react"
import {
  createBrowserRouter,
  Route,
  RouterProvider,
  Routes,
  useLocation,
  useMatch,
  useNavigationType,
  useRouteError
} from "react-router-dom"
import { AuthCard, AuthTitle } from "./components/AuthCard.tsx"
import { Icon } from "./components/Icon.tsx"
import { SessionExpiredDialog } from "./components/SessionExpiredDialog.tsx"
import { I18nProvider, useI18n } from "./i18n/index.tsx"
import { CookPage, preloadSoon, RecipeFormPage, SettingsPage, SharedRecipePage } from "./lazyPages.ts"
import { AuthPage } from "./pages/AuthPage.tsx"
import { RecipeListPage } from "./pages/RecipeListPage.tsx"
import { RecipePage } from "./pages/RecipePage.tsx"
import { SignInDonePage } from "./pages/SignInDonePage.tsx"
import { RecipesProvider, SessionProvider, useSession } from "./lib/state.tsx"
import { useUpdate } from "./lib/serviceWorker.ts"
import { SIGN_IN_DONE_PATH } from "./lib/signIn.ts"
import { useOnline } from "./lib/util.ts"
import { Actions, Banner, Brand, BrandLink, Button, buttonClass, Empty, PageContainer, TopBar, TopBarLink, TopBarNav } from "./ui/index.ts"

// Back/forward (POP) is left to the browser so it can restore the previous position.
function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  useLayoutEffect(() => {
    if (navigationType !== "POP") window.scrollTo(0, 0)
  }, [pathname, navigationType])
  return null
}

// What shows while the code of a page is fetched.
function Loading({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n()
  return <Suspense fallback={<Empty as="p">{t("common.loading")}</Empty>}>{children}</Suspense>
}

function Shell() {
  const { state } = useSession()
  const online = useOnline()
  const cooking = useMatch("/recipes/:id/cook") !== null
  const ready = state.status === "ready"
  useEffect(() => (ready && online ? preloadSoon() : undefined), [ready, online])
  if (state.status !== "ready") return null
  return (
    <RecipesProvider>
      {cooking ? (
        <Loading>
          <Routes>
            <Route path="/recipes/:id/cook" element={<CookPage />} />
          </Routes>
        </Loading>
      ) : (
        <Chrome online={online} />
      )}
      {state.expired && <SessionExpiredDialog user={state.user} />}
    </RecipesProvider>
  )
}

function Chrome({ online }: { readonly online: boolean }) {
  const { t } = useI18n()
  const update = useUpdate()
  return (
    <>
      <TopBar>
        <BrandLink to="/" end aria-label={t("nav.home")}>
          <Brand />
        </BrandLink>
        <TopBarNav>
          <TopBarLink to="/" end>
            <Icon name="book" />
            <span className="narrow:sr-only">{t("nav.recipes")}</span>
          </TopBarLink>
          {online && (
            <TopBarLink to="/recipes/new">
              <Icon name="plus" />
              <span className="narrow:sr-only">{t("nav.newRecipe")}</span>
            </TopBarLink>
          )}
          <TopBarLink to="/settings">
            <Icon name="toolbox" />
            <span className="narrow:sr-only">{t("nav.settings")}</span>
          </TopBarLink>
        </TopBarNav>
      </TopBar>
      {!online && <Banner>{t("common.offline")}</Banner>}
      {update.ready && (
        <Banner role="status">
          {t("common.update")}{" "}
          <Button size="sm" variant="primary" onClick={update.apply}>
            {t("common.update.apply")}
          </Button>
        </Banner>
      )}
      <PageContainer>
        <Loading>
          <Routes>
            <Route path="/" element={<RecipeListPage />} />
            <Route path="/recipes/new" element={<RecipeFormPage />} />
            <Route path="/recipes/:id" element={<RecipePage />} />
            <Route path="/recipes/:id/edit" element={<RecipeFormPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Empty as="p">{t("common.notFound")}</Empty>} />
          </Routes>
        </Loading>
      </PageContainer>
    </>
  )
}

function Gate() {
  const { state, retry } = useSession()
  const { t } = useI18n()
  switch (state.status) {
    case "loading":
      return <Empty as="p">{t("common.loading")}</Empty>
    case "unreachable":
      return (
        <AuthCard>
          <AuthTitle>{t("common.serverUnreachable.title")}</AuthTitle>
          <p className="text-center">{t("common.serverUnreachable.body")}</p>
          <Button onClick={retry}>{t("common.retry")}</Button>
        </AuthCard>
      )
    case "anonymous":
      return <AuthPage />
    case "ready":
      return <Shell />
  }
}

// Replaces the page when rendering throws, instead of leaving it blank. Home is a full page load: the app starts over.
function Crash() {
  const error = useRouteError()
  const { t } = useI18n()
  useEffect(() => console.error(error), [error])
  return (
    <AuthCard>
      <AuthTitle>{t("common.crash.title")}</AuthTitle>
      <p className="text-center">{t("common.crash.body")}</p>
      <Actions className="justify-center">
        <Button variant="primary" onClick={() => window.location.reload()}>
          <Icon name="rotate-counterclockwise" />
          {t("common.crash.reload")}
        </Button>
        <a className={buttonClass()} href="/">
          {t("common.crash.home")}
        </a>
      </Actions>
    </AuthCard>
  )
}

function Root() {
  return (
    <>
      <ScrollToTop />
      <Loading>
        <Routes>
          <Route path="/s/:token" element={<SharedRecipePage />} />
          <Route path={SIGN_IN_DONE_PATH} element={<SignInDonePage />} />
          <Route
            path="*"
            element={
              <SessionProvider>
                <Gate />
              </SessionProvider>
            }
          />
        </Routes>
      </Loading>
    </>
  )
}

// A data router, for useBlocker and the error element; the routes themselves stay declared as <Routes> in the components.
const router = createBrowserRouter([{ path: "*", element: <Root />, errorElement: <Crash /> }])

export function App() {
  return (
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>
  )
}

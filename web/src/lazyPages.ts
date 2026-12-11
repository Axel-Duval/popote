import { lazy } from "react"

// Pages the recipe list does not need, split from the main bundle and fetched on first visit.
const loaders = {
  RecipeFormPage: () => import("./pages/RecipeFormPage.tsx").then((module) => ({ default: module.RecipeFormPage })),
  CookPage: () => import("./pages/CookPage.tsx").then((module) => ({ default: module.CookPage })),
  SettingsPage: () => import("./pages/SettingsPage.tsx").then((module) => ({ default: module.SettingsPage }))
}

export const RecipeFormPage = lazy(loaders.RecipeFormPage)
export const CookPage = lazy(loaders.CookPage)
export const SettingsPage = lazy(loaders.SettingsPage)
export const SharedRecipePage = lazy(() => import("./pages/SharedRecipePage.tsx").then((module) => ({ default: module.SharedRecipePage })))

const preload = () => {
  for (const load of Object.values(loaders)) load().catch(() => undefined)
}

// The service worker only keeps what was fetched: a page never opened while online would be missing offline, cook mode
// first. So shortly after the app is up, the chunks are fetched in the background.
export const preloadSoon = (): (() => void) => {
  const id = window.setTimeout(preload, 2000)
  return () => window.clearTimeout(id)
}

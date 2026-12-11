// What a cook can do with a saved recipe besides reading it: share links, Markdown export.
// Free of React and of the browser: the HTTP client and the clipboard are passed in, so each rule can be tested with a fake.
import type { Recipe } from "@shared/recipes.ts"
import type { Share } from "@shared/shares.ts"
import type { Locale } from "@shared/locale.ts"
import { toMarkdown } from "@shared/markdown.ts"
import type { ApiClient } from "./api-types.ts"
import { attempt } from "./outcome.ts"
import type { Outcome } from "./outcome.ts"
import { slugify } from "./util.ts"

export type RecipeActionsClient = Pick<ApiClient["recipes"], "createShare">

export interface Clipboard {
  readonly writeText: (text: string) => Promise<void>
}

export const shareUrl = (origin: string, share: Pick<Share, "token">): string => `${origin}/s/${share.token}`

// False when the browser refuses (insecure origin, permission denied): the link is then still usable by hand.
export const copyShareLink = async (clipboard: Clipboard, origin: string, share: Share): Promise<boolean> => {
  try {
    await clipboard.writeText(shareUrl(origin, share))
    return true
  } catch {
    return false
  }
}

// A new link is copied right away. `copied` is false when only the copy failed: the link exists and must be listed.
export const createShareLink = (
  client: RecipeActionsClient,
  clipboard: Clipboard,
  origin: string,
  recipeId: Recipe["id"]
): Promise<Outcome<{ readonly share: Share; readonly copied: boolean }>> =>
  attempt(async () => {
    const share = await client.createShare({ params: { id: recipeId } })
    return { share, copied: await copyShareLink(clipboard, origin, share) }
  })

export interface FileDownload {
  readonly filename: string
  readonly content: string
  readonly type: string
}

export const markdownDownload = (recipe: Recipe, servings: number, locale: Locale): FileDownload => ({
  filename: `${slugify(recipe.title)}.md`,
  content: toMarkdown(recipe, servings, locale),
  type: "text/markdown"
})

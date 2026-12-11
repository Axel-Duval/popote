import { Context, Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { lookup } from "node:dns/promises"
import { BlockList, isIP } from "node:net"
import { errorFields, ImportFailed } from "../shared/errors.ts"
import type { ErrorCode } from "../shared/errors.ts"
import { ImportedPhoto, ImportRecipeInput, UrlImport } from "../shared/importing.ts"
import { mergeRecipes, normalizeRecipe } from "../shared/importedRecipe.ts"
import type { Locale } from "../shared/locale.ts"
import { Ai } from "./Ai.ts"
import { extractRecipe, metaImage, pageText, rawRecipe } from "./RecipePage.ts"
import type { PageRecipe } from "./RecipePage.ts"
import { Recipes } from "./Recipes.ts"

const MAX_PAGE_BYTES = 5_000_000
const MAX_PHOTO_BYTES = 8_000_000
const TIMEOUT_MS = 15_000
const MAX_REDIRECTS = 5
const MAX_AI_TEXT = 30_000
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Popote"

export type ResolveHost = (hostname: string) => Promise<ReadonlyArray<string>>

export const resolveHost: ResolveHost = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address)

// Members could otherwise make the server fetch its own network (router, other containers, cloud metadata).
const PRIVATE = new BlockList()
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3]
] as const)
  PRIVATE.addSubnet(network, prefix, "ipv4")
// IPv4-mapped IPv6 addresses (::ffff:10.0.0.1) are matched against the IPv4 rules by BlockList itself.
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8]
] as const)
  PRIVATE.addSubnet(network, prefix, "ipv6")

const failed = (code: ErrorCode, detail?: string) => new ImportFailed(errorFields(code, detail))

const assertPublic = async (url: URL, resolve: ResolveHost) => {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw failed("onlyHttp")
  const hostname = url.hostname.replace(/^\[|\]$/g, "")
  let addresses: ReadonlyArray<string>
  try {
    addresses = isIP(hostname) === 0 ? await resolve(hostname) : [hostname]
  } catch {
    throw failed("siteNotFound")
  }
  if (addresses.length === 0 || addresses.some((address) => PRIVATE.check(address, isIP(address) === 6 ? "ipv6" : "ipv4"))) {
    throw failed("privateAddress")
  }
}

const readLimited = async (response: Response, maxBytes: number, tooLarge: ErrorCode): Promise<Uint8Array> => {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel()
    throw failed(tooLarge)
  }
  if (response.body === null) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Array<Uint8Array> = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw failed(tooLarge)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

interface Download {
  readonly url: URL
  readonly contentType: string
  readonly bytes: Uint8Array
}

// Redirects are followed by hand so that every hop is checked against private addresses.
const download = async (
  fetch: typeof globalThis.fetch,
  resolve: ResolveHost,
  start: URL,
  options: { readonly accept: string; readonly maxBytes: number; readonly tooLarge: ErrorCode; readonly signal: AbortSignal }
): Promise<Download> => {
  let url = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url, resolve)
    const response = await fetch(url.href, {
      headers: { accept: options.accept, "accept-language": "fr-FR,fr;q=0.9,en;q=0.6", "user-agent": USER_AGENT },
      redirect: "manual",
      signal: options.signal
    })
    const location = response.headers.get("location")
    if (response.status >= 300 && response.status < 400 && location !== null) {
      await response.body?.cancel()
      url = new URL(location, url)
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw failed("siteError", String(response.status))
    }
    const bytes = await readLimited(response, options.maxBytes, options.tooLarge)
    return { url, contentType: response.headers.get("content-type")?.toLowerCase() ?? "", bytes }
  }
  throw failed("tooManyRedirects")
}

const charsetOf = (page: Download): string => {
  const declared = /charset\s*=\s*["']?([\w-]+)/i.exec(page.contentType)?.[1]
  if (declared !== undefined) return declared
  const head = new TextDecoder("latin1").decode(page.bytes.subarray(0, 4096))
  return /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8"
}

const decodeHtml = (page: Download): string => {
  try {
    return new TextDecoder(charsetOf(page)).decode(page.bytes)
  } catch {
    return new TextDecoder().decode(page.bytes)
  }
}

// What the site publishes, as text for the AI, which splits quantities, units and names and adds tags and seasons.
const recipeText = (page: PageRecipe): string =>
  [
    `Title: ${page.title}`,
    page.description === "" ? "" : `Description: ${page.description}`,
    page.servings === null ? "" : `Servings: ${page.servings}`,
    page.prepMinutes === null ? "" : `Prep time: ${page.prepMinutes} min`,
    page.cookMinutes === null ? "" : `Cook time: ${page.cookMinutes} min`,
    "Ingredients:",
    ...page.ingredientLines.map((line) => `- ${line}`),
    "Steps:",
    ...page.steps.map((step, index) => `${index + 1}. ${step}`),
    page.tags.length === 0 ? "" : `Site categories: ${page.tags.join(", ")}`
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_AI_TEXT)

export class RecipeImport extends Context.Service<
  RecipeImport,
  {
    fromUrl(url: string, locale: Locale): Effect.Effect<UrlImport, ImportFailed>
  }
>()("popote/server/RecipeImport") {
  static readonly layer = (resolve: ResolveHost = resolveHost) =>
    Layer.effect(
      RecipeImport,
      Effect.gen(function* () {
        const ai = yield* Ai
        const recipes = yield* Recipes
        const fetch = yield* FetchHttpClient.Fetch

        const get = (url: URL, options: { readonly accept: string; readonly maxBytes: number; readonly tooLarge: ErrorCode }) =>
          Effect.tryPromise({
            try: (signal) =>
              download(fetch, resolve, url, { ...options, signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) }),
            catch: (error) =>
              error instanceof ImportFailed
                ? error
                : error instanceof Error && error.name === "TimeoutError"
                  ? failed("siteTimeout")
                  : failed("siteUnreachable")
          })

        const withAi = (page: PageRecipe, locale: Locale) =>
          Effect.gen(function* () {
            const knownTags = yield* recipes.tags
            // Without the AI, the site's categories are kept only when the household already uses them.
            const plain = normalizeRecipe(rawRecipe(page), { knownTags, newTags: "household" })
            if (plain === null) return yield* failed("noStructuredData")
            if (!(yield* ai.configured)) return plain
            return yield* ai.importRecipe(new ImportRecipeInput({ locale, text: recipeText(page), image: null }), knownTags).pipe(
              Effect.map((tidied) => mergeRecipes(plain, tidied)),
              Effect.catch((error) => Effect.logWarning(`Recipe import kept the page as is: ${error.message}`).pipe(Effect.as(plain)))
            )
          })

        // Pages without structured data: only the AI can find the recipe in the text.
        const fromText = (html: string, locale: Locale) =>
          Effect.gen(function* () {
            if (!(yield* ai.configured)) return yield* failed("noStructuredData")
            return yield* ai
              .importRecipe(new ImportRecipeInput({ locale, text: pageText(html, MAX_AI_TEXT), image: null }), yield* recipes.tags)
              .pipe(
                // The AI failure keeps its code, so the client shows the same translated message.
                Effect.mapError((error) => new ImportFailed({ code: error.code, message: error.message, detail: error.detail }))
              )
          })

        const photo = (url: string) =>
          get(new URL(url), {
            accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
            maxBytes: MAX_PHOTO_BYTES,
            tooLarge: "photoTooLarge"
          }).pipe(
            Effect.flatMap((image) =>
              image.contentType.startsWith("image/") && !image.contentType.startsWith("image/svg")
                ? Effect.succeed(
                    new ImportedPhoto({
                      contentType: image.contentType.split(";")[0]!.trim(),
                      base64: Buffer.from(image.bytes).toString("base64")
                    })
                  )
                : Effect.fail(failed("notAPhoto"))
            ),
            // The recipe is still worth importing without its picture.
            Effect.catch((error) => Effect.logWarning(`Recipe photo skipped: ${error.message}`).pipe(Effect.as(null)))
          )

        const fromUrl = Effect.fn("RecipeImport.fromUrl")(function* (input: string, locale: Locale) {
          const start = URL.canParse(input.trim()) ? new URL(input.trim()) : null
          if (start === null) return yield* failed("invalidLink")
          const page = yield* get(start, {
            accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
            maxBytes: MAX_PAGE_BYTES,
            tooLarge: "pageTooLarge"
          })
          if (page.contentType !== "" && !page.contentType.includes("html")) {
            return yield* failed("notAWebPage")
          }
          const html = decodeHtml(page)
          const sourceUrl = page.url.href
          const found = extractRecipe(html, sourceUrl)
          const recipe = found === null ? yield* fromText(html, locale) : yield* withAi(found, locale)
          const imageUrl = found?.imageUrl ?? metaImage(html, sourceUrl)
          return new UrlImport({ recipe, sourceUrl, photo: imageUrl === null ? null : yield* photo(imageUrl) })
        })

        return RecipeImport.of({ fromUrl })
      })
    )
}

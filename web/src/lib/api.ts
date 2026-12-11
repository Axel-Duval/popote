import { translate } from "../i18n/index.tsx"
import { serverErrorText } from "../i18n/serverErrors.ts"
import { API_ROUTES } from "./api-routes.ts"
import type { ApiClient, ClientRequest } from "./api-types.ts"

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const messageFor = (status: number, body: unknown): string => {
  if (status === 400) return translate("errors.invalidInput")
  if (typeof body === "object" && body !== null) {
    const text = serverErrorText(body)
    if (text !== undefined) return text
  }
  return translate("errors.unexpectedStatus", { status })
}

const fillPath = (template: string, params: ClientRequest["params"]): string =>
  template.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params?.[name] ?? ""))

const withQuery = (path: string, query: ClientRequest["query"]): string =>
  query === undefined ? path : `${path}?${new URLSearchParams(query)}`

const sessionExpiredListeners = new Set<() => void>()

// Called whenever the server refuses a request because the session cookie is missing or expired. Returns the unsubscribe.
export const onSessionExpired = (listener: () => void): (() => void) => {
  sessionExpiredListeners.add(listener)
  return () => sessionExpiredListeners.delete(listener)
}

const NOT_JSON = Symbol("not JSON")

// A proxy or a misrouted request can answer with an HTML page: that must not surface as a raw SyntaxError.
const parseBody = (text: string): unknown => {
  if (text === "") return undefined
  try {
    return JSON.parse(text)
  } catch {
    return NOT_JSON
  }
}

const isSessionExpired = (status: number, body: unknown): boolean =>
  status === 401 && typeof body === "object" && body !== null && "code" in body && body.code === "sessionExpired"

const send = async (method: string, path: string, body: unknown): Promise<unknown> => {
  const headers = new Headers()
  let payload: BodyInit | undefined
  if (body instanceof Blob) {
    headers.set("content-type", body.type || "application/octet-stream")
    payload = body
  } else if (body !== undefined) {
    headers.set("content-type", "application/json")
    payload = JSON.stringify(body)
  }
  let response: Response
  try {
    response = await fetch(path, { method, headers, body: payload, credentials: "same-origin" })
  } catch {
    throw new ApiError(0, translate("errors.unreachable"))
  }
  if (response.status === 204) return undefined
  const data = parseBody(await response.text())
  if (!response.ok) {
    if (isSessionExpired(response.status, data)) for (const listener of sessionExpiredListeners) listener()
    throw new ApiError(response.status, messageFor(response.status, data))
  }
  if (data === NOT_JSON) throw new ApiError(response.status, translate("errors.invalidResponse"))
  return data
}

// One method per endpoint of the shared HttpApi, e.g. `api.recipes.get({ params: { id } })`.
// Failures reject with an ApiError carrying the HTTP status (0 when the server is unreachable).
export const api = Object.fromEntries(
  Object.entries(API_ROUTES).map(([group, endpoints]) => [
    group,
    Object.fromEntries(
      Object.entries(endpoints).map(([name, [method, path]]) => [
        name,
        (request?: ClientRequest) => send(method, withQuery(fillPath(path, request?.params), request?.query), request?.payload)
      ])
    )
  ])
) as unknown as ApiClient

export const photoUrl = (recipe: { id: string; photoVersion: number | null }) =>
  recipe.photoVersion === null ? null : `${fillPath(API_ROUTES.recipes.getPhoto[1], { id: recipe.id })}?v=${recipe.photoVersion}`

export const thumbnailUrl = (recipe: { id: string; photoVersion: number | null }) =>
  recipe.photoVersion === null ? null : `${fillPath(API_ROUTES.recipes.getThumbnail[1], { id: recipe.id })}?v=${recipe.photoVersion}`

export const stepPhotoUrl = (recipeId: string, step: { id: string; photoVersion: number | null }) =>
  step.photoVersion === null
    ? null
    : `${fillPath(API_ROUTES.recipes.getStepPhoto[1], { id: recipeId, stepId: step.id })}?v=${step.photoVersion}`

export const sharedPhotoUrl = (token: string) => fillPath(API_ROUTES.shared.getPhoto[1], { token })

export const sharedStepPhotoUrl = (token: string, step: { id: string; photoVersion: number | null }) =>
  step.photoVersion === null ? null : fillPath(API_ROUTES.shared.getStepPhoto[1], { token, stepId: step.id })

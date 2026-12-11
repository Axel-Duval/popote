import { errorMessage } from "./util.ts"

// Result of a request a page triggers: pages render the error, they never catch.
export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

export const attempt = async <T>(request: () => Promise<T>): Promise<Outcome<T>> => {
  try {
    return { ok: true, value: await request() }
  } catch (cause) {
    return { ok: false, error: errorMessage(cause) }
  }
}

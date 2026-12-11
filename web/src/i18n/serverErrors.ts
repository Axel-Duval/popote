import type { ErrorCode } from "@shared/errors.ts"
import { isMessageKey, translate } from "./index.tsx"
import type { MessageKey } from "./index.tsx"

// Every error code the server can send must have a dictionary entry: a missing translation fails the type check.
type MissingTranslation = Exclude<`errors.server.${ErrorCode}`, MessageKey>
export const everyErrorCodeIsTranslated: [MissingTranslation] extends [never] ? true : never = true

// Translates an error body sent by the server. The code is what gets translated; the English message is only a
// fallback for a code this client does not know (a newer server). `detail` is shown after the text, in parentheses.
export const serverErrorText = (body: object): string | undefined => {
  const { code, detail, message } = body as { code?: unknown; detail?: unknown; message?: unknown }
  const key = `errors.server.${String(code)}`
  if (typeof code === "string" && isMessageKey(key)) {
    const text = translate(key)
    return typeof detail === "string" && detail !== "" ? `${text} (${detail})` : text
  }
  return typeof message === "string" ? message : undefined
}

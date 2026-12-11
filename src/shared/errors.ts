import { Schema } from "effect"

// Stable identity of every error the server reports to users. The web client translates the code, never the message:
// the English message is only for logs and non-UI clients. Each code has a matching `errors.server.<code>` dictionary entry.
export const ERROR_CODES = [
  "aiNotConfigured",
  "aiInvalidResponse",
  "aiRejected",
  "aiQuota",
  "aiRefused",
  "aiUnreachable",
  "aiError",
  "notAPdf",
  "nothingToAnalyze",
  "noRecipeFound",
  "usernameTaken",
  "alreadyConfigured",
  "invalidCredentials",
  "userNotFound",
  "cannotDeleteSelf",
  "cannotDeleteLastAdmin",
  "wrongPassword",
  "adminOnly",
  "sessionExpired",
  "tooManyAttempts",
  "recipeNotFound",
  "stepNotFound",
  "photoNotFound",
  "invalidPhoto",
  "reviewNotFound",
  "reviewForbidden",
  "linkNotFound",
  "linkRevoked",
  "onlyHttp",
  "invalidLink",
  "notAWebPage",
  "siteNotFound",
  "siteUnreachable",
  "siteTimeout",
  "siteError",
  "tooManyRedirects",
  "privateAddress",
  "noStructuredData",
  "notAPhoto",
  "photoTooLarge",
  "pageTooLarge"
] as const
export const ErrorCode = Schema.Literals(ERROR_CODES)
export type ErrorCode = typeof ErrorCode.Type

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  aiNotConfigured: "AI is not configured: set the AI_API_KEY environment variable",
  aiInvalidResponse: "The AI response is invalid, please try again",
  aiRejected: "AI API key rejected or invalid request",
  aiQuota: "AI quota exceeded, please try again in a moment",
  aiRefused: "The AI refused to process this content",
  aiUnreachable: "The AI service is unreachable or too slow",
  aiError: "The AI service responded with an error",
  notAPdf: "This file is not a valid PDF",
  nothingToAnalyze: "Provide a text, a photo or a PDF to analyze",
  noRecipeFound: "No recipe was found in this content",
  usernameTaken: "This username already exists",
  alreadyConfigured: "The application is already set up",
  invalidCredentials: "Invalid credentials",
  userNotFound: "User not found",
  cannotDeleteSelf: "You cannot delete your own account",
  cannotDeleteLastAdmin: "The last administrator cannot be deleted",
  wrongPassword: "Current password is incorrect",
  adminOnly: "Administrators only",
  sessionExpired: "Session expired",
  tooManyAttempts: "Too many attempts, please try again later",
  recipeNotFound: "Recipe not found",
  stepNotFound: "Step not found",
  photoNotFound: "Photo not found",
  invalidPhoto: "The photo must be a JPEG under 8 MB",
  reviewNotFound: "Review not found",
  reviewForbidden: "Only the author or an administrator can delete this review",
  linkNotFound: "Link not found",
  linkRevoked: "Invalid or revoked link",
  onlyHttp: "Only http and https links are accepted",
  invalidLink: "This link is not valid",
  notAWebPage: "This link does not lead to a web page",
  siteNotFound: "This site could not be found",
  siteUnreachable: "This site could not be reached",
  siteTimeout: "The site is taking too long to respond",
  siteError: "The site responded with an error",
  tooManyRedirects: "This link redirects too many times",
  privateAddress: "This link points to a private address, which cannot be imported",
  noStructuredData:
    "This site does not describe its recipe in a machine-readable format. Set the AI_API_KEY environment variable to import it with AI.",
  notAPhoto: "This is not a photo",
  photoTooLarge: "Photo too large",
  pageTooLarge: "This page is too large"
}

// `detail` is a free-form technical complement (an HTTP status, the provider's explanation) shown after the translated text.
const ErrorFields = { code: ErrorCode, message: Schema.String, detail: Schema.optional(Schema.String) }

export const errorFields = (code: ErrorCode, detail?: string) => ({
  code,
  message: detail === undefined ? ERROR_MESSAGES[code] : `${ERROR_MESSAGES[code]} (${detail})`,
  ...(detail === undefined ? {} : { detail })
})

export class Unauthorized extends Schema.TaggedError<Unauthorized>()("Unauthorized", ErrorFields, { httpApiStatus: 401 }) {}

export class Forbidden extends Schema.TaggedError<Forbidden>()("Forbidden", ErrorFields, { httpApiStatus: 403 }) {}

export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", ErrorFields, { httpApiStatus: 404 }) {}

export class Conflict extends Schema.TaggedError<Conflict>()("Conflict", ErrorFields, { httpApiStatus: 409 }) {}

export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()("TooManyAttempts", ErrorFields, { httpApiStatus: 429 }) {}

export class InvalidPhoto extends Schema.TaggedError<InvalidPhoto>()("InvalidPhoto", ErrorFields, { httpApiStatus: 422 }) {}

export class AiNotConfigured extends Schema.TaggedError<AiNotConfigured>()("AiNotConfigured", ErrorFields, { httpApiStatus: 503 }) {}

export class AiFailed extends Schema.TaggedError<AiFailed>()("AiFailed", ErrorFields, { httpApiStatus: 502 }) {}

export class ImportFailed extends Schema.TaggedError<ImportFailed>()("ImportFailed", ErrorFields, { httpApiStatus: 422 }) {}

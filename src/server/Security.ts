import { createHash, randomBytes, randomUUID } from "node:crypto"
import { Clock, Effect } from "effect"

export const newId = Effect.sync(() => randomUUID())

export const nowIso = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()))

export const newToken = Effect.sync(() => randomBytes(32).toString("base64url"))

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")

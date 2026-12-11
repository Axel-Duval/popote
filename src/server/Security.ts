import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto"
import { Clock, Effect } from "effect"

const KEY_LENGTH = 64
// Cost parameters are stored in each hash so they can be raised later.
const SCRYPT = { N: 16384, r: 8, p: 1 } as const

const derive = (password: string, salt: Buffer, params: { N: number; r: number; p: number }) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, params, (error, key) => (error ? reject(error) : resolve(key)))
  })

export const hashPassword = (password: string): Effect.Effect<string> =>
  Effect.promise(async () => {
    const salt = randomBytes(16)
    const key = await derive(password, salt, SCRYPT)
    return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`
  })

export const verifyPassword = (password: string, stored: string): Effect.Effect<boolean> =>
  Effect.promise(async () => {
    const [scheme, n, r, p, salt, key] = stored.split("$")
    if (scheme !== "scrypt" || !n || !r || !p || !salt || !key) return false
    const expected = Buffer.from(key, "base64")
    const actual = await derive(password, Buffer.from(salt, "base64"), { N: Number(n), r: Number(r), p: Number(p) })
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  })

export const newId = Effect.sync(() => randomUUID())

export const nowIso = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()))

export const newToken = Effect.sync(() => randomBytes(32).toString("base64url"))

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")

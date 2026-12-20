// An OpenID Connect provider held in memory, reached through the `fetch` given to the app, so tests sign in through
// the real flow: discovery, the redirect with PKCE, the token endpoint, a signed ID token and userinfo.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto"
import { Redacted } from "effect"
import type { OidcSettings } from "./Oidc.ts"
import type { Client } from "./test-client.ts"

export interface FakeUser {
  readonly sub: string
  readonly preferred_username?: string
  readonly name?: string
  readonly email?: string
}

interface Grant {
  readonly user: FakeUser
  readonly nonce: string
  readonly challenge: string
  readonly redirectUri: string
}

const CLIENT_ID = "popote"
const CLIENT_SECRET = "s3cret"
const PUBLIC_URL = "http://localhost"

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url")

export class FakeOidcProvider {
  readonly issuer: string
  constructor(issuer = "https://id.test") {
    this.issuer = issuer
  }

  // Claims left out of the ID token, to be served by userinfo only.
  userinfoOnly = false
  // Fails every request to the provider, as if it were down.
  down = false
  readonly requests: Array<string> = []
  private readonly keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
  private readonly kid = "test-key"
  private readonly codes = new Map<string, Grant>()
  private readonly tokens = new Map<string, FakeUser>()

  get settings(): OidcSettings {
    return {
      issuer: this.issuer,
      clientId: CLIENT_ID,
      clientSecret: Redacted.make(CLIENT_SECRET),
      publicUrl: PUBLIC_URL,
      fetch: (input, init) => this.fetch(new Request(input, init))
    }
  }

  // What the provider's sign-in page does once the person is recognized: back to Popote with a code.
  authorize(authorizationUrl: string, user: FakeUser): string {
    const url = new URL(authorizationUrl)
    const params = url.searchParams
    if (`${url.origin}${url.pathname}` !== `${this.issuer}/authorize`)
      throw new Error(`not the authorization endpoint: ${authorizationUrl}`)
    if (params.get("client_id") !== CLIENT_ID || params.get("response_type") !== "code") throw new Error("bad authorization request")
    if (params.get("code_challenge_method") !== "S256") throw new Error("PKCE S256 expected")
    const code = base64url(randomBytes(16))
    const redirectUri = params.get("redirect_uri")!
    this.codes.set(code, { user, nonce: params.get("nonce")!, challenge: params.get("code_challenge")!, redirectUri })
    const callback = new URL(redirectUri)
    callback.searchParams.set("code", code)
    callback.searchParams.set("state", params.get("state")!)
    callback.searchParams.set("iss", this.issuer)
    return callback.href
  }

  // What the provider does when the person declines or is not allowed in.
  deny(authorizationUrl: string): string {
    const params = new URL(authorizationUrl).searchParams
    const callback = new URL(params.get("redirect_uri")!)
    callback.searchParams.set("error", "access_denied")
    callback.searchParams.set("state", params.get("state")!)
    return callback.href
  }

  private idToken(user: FakeUser, nonce: string): string {
    const now = Math.floor(Date.now() / 1000)
    const profile = this.userinfoOnly ? {} : { preferred_username: user.preferred_username, name: user.name, email: user.email }
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: this.kid }))
    const payload = base64url(
      JSON.stringify({ iss: this.issuer, aud: CLIENT_ID, sub: user.sub, nonce, iat: now, exp: now + 300, auth_time: now, ...profile })
    )
    const signature = sign("sha256", Buffer.from(`${header}.${payload}`), this.keys.privateKey)
    return `${header}.${payload}.${base64url(signature)}`
  }

  private async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    this.requests.push(`${request.method} ${url.pathname}`)
    if (this.down) throw new TypeError("fetch failed")
    if (url.origin !== this.issuer) return new Response("unexpected host", { status: 500 })
    switch (url.pathname) {
      case "/.well-known/openid-configuration":
        return Response.json({
          issuer: this.issuer,
          authorization_endpoint: `${this.issuer}/authorize`,
          token_endpoint: `${this.issuer}/token`,
          userinfo_endpoint: `${this.issuer}/userinfo`,
          jwks_uri: `${this.issuer}/jwks`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["client_secret_basic"]
        })
      case "/jwks":
        return Response.json({ keys: [{ ...this.keys.publicKey.export({ format: "jwk" }), kid: this.kid, alg: "RS256", use: "sig" }] })
      case "/token":
        return this.token(request)
      case "/userinfo": {
        const user = this.tokens.get((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""))
        return user === undefined ? new Response(null, { status: 401 }) : Response.json(user)
      }
      default:
        return new Response("not found", { status: 404 })
    }
  }

  private async token(request: Request): Promise<Response> {
    const expected = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`
    if (request.headers.get("authorization") !== expected) return Response.json({ error: "invalid_client" }, { status: 401 })
    const body = new URLSearchParams(await request.text())
    const grant = this.codes.get(body.get("code") ?? "")
    // A code is good for one exchange only.
    this.codes.delete(body.get("code") ?? "")
    const verifier = body.get("code_verifier") ?? ""
    if (
      grant === undefined ||
      body.get("grant_type") !== "authorization_code" ||
      body.get("redirect_uri") !== grant.redirectUri ||
      base64url(createHash("sha256").update(verifier).digest()) !== grant.challenge
    ) {
      return Response.json({ error: "invalid_grant" }, { status: 400 })
    }
    const accessToken = base64url(randomBytes(16))
    this.tokens.set(accessToken, grant.user)
    return Response.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 300,
      id_token: this.idToken(grant.user, grant.nonce)
    })
  }
}

// Signs `client` in as `user` the way a browser would: start, the provider's page, then the callback.
export const signIn = async (client: Client, provider: FakeOidcProvider, user: FakeUser, returnTo = "/") => {
  const start = await client.call("GET", `/api/auth/oidc/start?returnTo=${encodeURIComponent(returnTo)}`)
  if (start.status !== 302) throw new Error(`start answered ${start.status}`)
  const callback = new URL(provider.authorize(start.headers.get("location")!, user))
  return client.call("GET", `${callback.pathname}${callback.search}`)
}

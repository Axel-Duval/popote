// Types of the web API client, derived from the shared HttpApi definition. Type-only: nothing here reaches the bundle.
import type { Api } from "@shared/api.ts"
import type { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

type Groups = typeof Api extends HttpApi.HttpApi<infer _Id, infer G> ? G : never

// A "/" endpoint under a prefix is typed "/api/users/" but routed as "/api/users".
type RoutedPath<P extends string> = P extends `${infer Rest}/` ? (Rest extends "" ? P : Rest) : P

// Method and path of every endpoint, as literal types: the generated route table must match them exactly.
export type ApiRoutes = {
  readonly [G in Groups as HttpApiGroup.Identifier<G>]: {
    readonly [E in HttpApiGroup.Endpoints<G> as HttpApiEndpoint.Identifier<E>]: readonly [E["method"], RoutedPath<E["path"]>]
  }
}

type IsNever<T> = [T] extends [never] ? true : false

// Photos are uploaded as Blobs straight from the browser; every other payload is JSON.
type Wire<T> = T extends Uint8Array ? Blob : T

// Requests use the decoded shapes: once encoded to JSON they are typed as plain `Json`, which would accept anything.
type RequestOf<E extends HttpApiEndpoint.ConstraintRequest> = (IsNever<E["~Params"]> extends true
  ? unknown
  : { readonly params: E["~Params"]["Type"] }) &
  (IsNever<E["~Query"]> extends true ? unknown : { readonly query: E["~Query"]["Type"] }) &
  (IsNever<E["~Payload"]> extends true ? unknown : { readonly payload: Wire<E["~Payload"]["Type"]> })

// Responses are typed as the decoded domain values the UI works with. The JSON is not decoded at runtime;
// both shapes are identical for everything the web reads (branded ids are strings, classes are plain objects).
type SuccessOf<E extends HttpApiEndpoint.ConstraintRequest> = E["~Success"]["Type"]

type Method<E extends HttpApiEndpoint.ConstraintRequest> = [IsNever<E["~Params"]>, IsNever<E["~Query"]>, IsNever<E["~Payload"]>] extends [
  true,
  true,
  true
]
  ? () => Promise<SuccessOf<E>>
  : (request: RequestOf<E>) => Promise<SuccessOf<E>>

export type ApiClient = {
  readonly [G in Groups as HttpApiGroup.Identifier<G>]: {
    readonly [E in HttpApiGroup.Endpoints<G> as HttpApiEndpoint.Identifier<E>]: E extends HttpApiEndpoint.ConstraintRequest
      ? Method<E>
      : never
  }
}

export interface ClientRequest {
  readonly params?: Readonly<Record<string, string>>
  readonly query?: Readonly<Record<string, string>>
  readonly payload?: unknown
}

// An entry is a string (with "{name}" parameters) or a plural picked from the "count" parameter.
export type Msg = string | { readonly one: string; readonly other: string }

// Same shape as the French dictionary: a missing or extra key does not compile.
export type Translate<T> = { readonly [K in keyof T]: T[K] extends string ? string : { readonly one: string; readonly other: string } }

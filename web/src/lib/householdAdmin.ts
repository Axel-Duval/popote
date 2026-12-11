// Household administration and data backup behind the settings page: user list changes, JSON export and import.
// Free of React and of the browser: the HTTP client is passed in, so each rule can be tested with a fake.
import type { Role, User } from "@shared/users.ts"
import { BACKUP_FORMAT } from "@shared/backupFormat.ts"
import type { ApiClient } from "./api-types.ts"
import { attempt } from "./outcome.ts"
import type { Outcome } from "./outcome.ts"
import { errorMessage } from "./util.ts"

export type HouseholdClient = {
  readonly users: Pick<ApiClient["users"], "list" | "create" | "remove">
  readonly data: Pick<ApiClient["data"], "export" | "import">
}

export interface NewUser {
  readonly username: string
  readonly displayName: string
  readonly password: string
  readonly role: Role
}

// A change to the user list. `applied` tells whether the change itself went through; `users` is the refreshed list,
// absent when it could not be fetched (the caller keeps what it shows). `error` is the first failure, if any.
export interface UserChange {
  readonly applied: boolean
  readonly users: ReadonlyArray<User> | null
  readonly error: string | null
}

const thenRefresh = async (client: HouseholdClient, change: () => Promise<unknown>): Promise<UserChange> => {
  const done = await attempt(change)
  if (!done.ok) return { applied: false, users: null, error: done.error }
  const refreshed = await attempt(() => client.users.list())
  return refreshed.ok ? { applied: true, users: refreshed.value, error: null } : { applied: true, users: null, error: refreshed.error }
}

// Usernames are case-insensitive and stored lowercase.
export const createUser = (client: HouseholdClient, user: NewUser): Promise<UserChange> =>
  thenRefresh(client, () =>
    client.users.create({
      payload: {
        username: user.username.trim().toLowerCase(),
        displayName: user.displayName.trim(),
        password: user.password,
        role: user.role
      }
    })
  )

export const deleteUser = (client: HouseholdClient, user: Pick<User, "id">): Promise<UserChange> =>
  thenRefresh(client, () => client.users.remove({ params: { id: user.id } }))

export interface BackupFile {
  readonly filename: string
  readonly content: string
  readonly type: string
}

export const exportBackup = (client: HouseholdClient, now: Date): Promise<Outcome<BackupFile>> =>
  attempt(async () => ({
    filename: `popote-${now.toISOString().slice(0, 10)}.json`,
    content: JSON.stringify(await client.data.export(), null, 2),
    type: "application/json"
  }))

export type ImportOutcome =
  | { readonly ok: true; readonly imported: number }
  | { readonly ok: false; readonly reason: "invalidFile" }
  // `found` is the format the file declares, null when it declares none.
  | { readonly ok: false; readonly reason: "unsupportedFormat"; readonly found: string | null }
  | { readonly ok: false; readonly reason: "failed"; readonly error: string }

const declaredFormat = (content: unknown): string | null =>
  typeof content === "object" && content !== null && "format" in content && typeof content.format === "string" ? content.format : null

// The file is only checked here for being JSON in the current format version, so the cook is told which version a file
// has; the server validates the rest of the backup and says what is wrong with it.
export const importBackup = async (client: HouseholdClient, file: { readonly text: () => Promise<string> }): Promise<ImportOutcome> => {
  try {
    const content: unknown = JSON.parse(await file.text())
    const found = declaredFormat(content)
    if (found !== BACKUP_FORMAT) return { ok: false, reason: "unsupportedFormat", found }
    const { imported } = await client.data.import({ payload: content as never })
    return { ok: true, imported }
  } catch (cause) {
    return cause instanceof SyntaxError ? { ok: false, reason: "invalidFile" } : { ok: false, reason: "failed", error: errorMessage(cause) }
  }
}

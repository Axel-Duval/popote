import type { User } from "@shared/users.ts"
import { describe, expect, it, vi } from "vitest"

// The interface language is detected when the i18n module is first imported: pin it so messages are predictable.
vi.hoisted(() => {
  Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true })
})

import { createUser, deleteUser, exportBackup, importBackup } from "./householdAdmin.ts"
import type { HouseholdClient } from "./householdAdmin.ts"

const user = (id: string, username = id): User => ({ id, username, displayName: id, role: "member" }) as unknown as User

// In-memory stand-in for the household endpoints. `fail` makes the named calls reject with the given message.
const fakeClient = (initial: ReadonlyArray<User> = [user("ana")]) => {
  const users = [...initial]
  const calls: Array<string> = []
  const failing = new Map<string, string>()
  const call = async <T>(name: string, run: () => T): Promise<T> => {
    calls.push(name)
    const message = failing.get(name)
    if (message !== undefined) throw new Error(message)
    return run()
  }
  const client: HouseholdClient = {
    users: {
      list: () => call("list", () => [...users]),
      create: ({ payload }) =>
        call("create", () => {
          const created = user(`id-${payload.username}`, payload.username)
          users.push(created)
          return created
        }),
      remove: ({ params }) =>
        call(
          "remove",
          () =>
            void users.splice(
              users.findIndex((u) => u.id === params.id),
              1
            )
        )
    },
    data: {
      export: () => call("export", () => ({ format: "popote/v1", exportedAt: "now", recipes: [] }) as never),
      import: ({ payload }) =>
        call("import", () => ({ imported: (payload as unknown as { recipes: ReadonlyArray<unknown> }).recipes.length }))
    }
  }
  return { client, users, calls, fail: (name: string, message: string) => failing.set(name, message) }
}

const file = (content: string) => ({ text: async () => content })

describe("user administration", () => {
  it("creates a user with a normalized username and returns the refreshed list", async () => {
    const fake = fakeClient()
    const change = await createUser(fake.client, { username: "  Bob ", displayName: " Bob ", password: "secret123", role: "member" })
    expect(change.applied).toBe(true)
    expect(change.error).toBeNull()
    expect(change.users?.map((u) => u.username)).toEqual(["ana", "bob"])
  })

  it("reports a refused creation without refreshing", async () => {
    const fake = fakeClient()
    fake.fail("create", "Username already taken")
    expect(await createUser(fake.client, { username: "ana", displayName: "Ana", password: "secret123", role: "admin" })).toEqual({
      applied: false,
      users: null,
      error: "Username already taken"
    })
    expect(fake.calls).toEqual(["create"])
  })

  it("keeps the change as applied when only the refresh fails", async () => {
    const fake = fakeClient()
    fake.fail("list", "Server unreachable")
    expect(await deleteUser(fake.client, user("ana"))).toEqual({ applied: true, users: null, error: "Server unreachable" })
    expect(fake.users).toEqual([])
  })

  it("deletes a user and returns the refreshed list", async () => {
    const fake = fakeClient([user("ana"), user("bob")])
    expect(await deleteUser(fake.client, user("bob"))).toEqual({ applied: true, users: [user("ana")], error: null })
  })
})

describe("backup", () => {
  it("exports a dated, pretty-printed JSON file", async () => {
    const result = await exportBackup(fakeClient().client, new Date("2026-03-04T23:59:00Z"))
    expect(result).toEqual({
      ok: true,
      value: {
        filename: "popote-2026-03-04.json",
        content: JSON.stringify({ format: "popote/v1", exportedAt: "now", recipes: [] }, null, 2),
        type: "application/json"
      }
    })
  })

  it("propagates an export failure", async () => {
    const fake = fakeClient()
    fake.fail("export", "Forbidden")
    expect(await exportBackup(fake.client, new Date())).toEqual({ ok: false, error: "Forbidden" })
  })

  it("imports a backup file and reports the count", async () => {
    const fake = fakeClient()
    expect(await importBackup(fake.client, file(JSON.stringify({ format: "popote/v1", recipes: [{}, {}] })))).toEqual({
      ok: true,
      imported: 2
    })
  })

  it("tells which format a file has when it is not the current one, without calling the server", async () => {
    const fake = fakeClient()
    expect(await importBackup(fake.client, file(JSON.stringify({ format: "home-cooked/v3", recipes: [] })))).toEqual({
      ok: false,
      reason: "unsupportedFormat",
      found: "home-cooked/v3"
    })
    expect(await importBackup(fake.client, file(JSON.stringify({ recipes: [] })))).toEqual({
      ok: false,
      reason: "unsupportedFormat",
      found: null
    })
    expect(await importBackup(fake.client, file("[]"))).toEqual({ ok: false, reason: "unsupportedFormat", found: null })
    expect(fake.calls).toEqual([])
  })

  it("rejects a file that is not JSON without calling the server", async () => {
    const fake = fakeClient()
    expect(await importBackup(fake.client, file("not json"))).toEqual({ ok: false, reason: "invalidFile" })
    expect(fake.calls).toEqual([])
  })

  it("propagates the server's rejection and unreadable files", async () => {
    const fake = fakeClient()
    fake.fail("import", "Invalid input")
    expect(await importBackup(fake.client, file(JSON.stringify({ format: "popote/v1", recipes: [] })))).toEqual({
      ok: false,
      reason: "failed",
      error: "Invalid input"
    })
    const unreadable = { text: async (): Promise<string> => Promise.reject(new Error("Read error")) }
    expect(await importBackup(fake.client, unreadable)).toEqual({ ok: false, reason: "failed", error: "Read error" })
  })
})

import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { BACKUP_FORMAT } from "./backupFormat.ts"

describe("backup format", () => {
  it("is versioned with the major version of the app", () => {
    const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }
    expect(BACKUP_FORMAT).toBe(`popote/v${version.split(".")[0]}`)
  })
})

import { describe, expect, it } from "vitest"
import { createReloader } from "./reloader.ts"

// A fetch the test answers by hand, in any order.
const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const setup = () => {
  const fetches: Array<ReturnType<typeof deferred<string>>> = []
  const shown: Array<string> = []
  const failures: Array<unknown> = []
  const reloader = createReloader({
    load: () => {
      const next = deferred<string>()
      fetches.push(next)
      return next.promise
    },
    apply: (value) => shown.push(value),
    fail: (cause) => failures.push(cause)
  })
  return { fetches, shown, failures, reloader }
}

describe("reloader", () => {
  it("shows the answer of a fetch nothing disturbed", async () => {
    const { fetches, shown, reloader } = setup()
    const done = reloader.reload()
    fetches[0]!.resolve("list")
    await done
    expect(shown).toEqual(["list"])
  })

  it("drops an older answer that arrives after a newer one", async () => {
    const { fetches, shown, reloader } = setup()
    const first = reloader.reload()
    const second = reloader.reload()
    fetches[1]!.resolve("new")
    await second
    fetches[0]!.resolve("old")
    await first
    expect(shown).toEqual(["new"])
  })

  it("fetches again when the list was changed while it was in flight", async () => {
    const { fetches, shown, reloader } = setup()
    const done = reloader.reload()
    reloader.changed()
    fetches[0]!.resolve("before the change")
    await Promise.resolve()
    expect(shown).toEqual([])
    fetches[1]!.resolve("after the change")
    await done
    expect(shown).toEqual(["after the change"])
  })

  it("reports a failure only for the latest fetch", async () => {
    const { fetches, failures, reloader } = setup()
    const first = reloader.reload()
    const second = reloader.reload()
    fetches[0]!.reject(new Error("stale"))
    await first
    expect(failures).toEqual([])
    fetches[1]!.reject(new Error("current"))
    await second
    expect(failures).toEqual([new Error("current")])
  })
})

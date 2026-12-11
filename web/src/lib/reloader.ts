// Fetches a list again and again while the user changes it locally, without a stale answer ever winning. Free of React:
// the fetch and what to do with its answer are passed in.
export interface Reloader {
  readonly reload: () => Promise<void>
  // To call after every local change of the list.
  readonly changed: () => void
}

export const createReloader = <T>(options: {
  readonly load: () => Promise<T>
  readonly apply: (value: T) => void
  readonly fail: (cause: unknown) => void
}): Reloader => {
  let requests = 0
  let changes = 0

  const reload = async (): Promise<void> => {
    const request = ++requests
    const seen = changes
    try {
      const value = await options.load()
      // A newer fetch is under way: its answer is the one to show.
      if (request !== requests) return
      // The answer may predate a change made meanwhile (a save the server had not seen yet): ask again rather than show it.
      if (seen !== changes) return reload()
      options.apply(value)
    } catch (cause) {
      if (request === requests) options.fail(cause)
    }
  }

  return { reload, changed: () => void changes++ }
}

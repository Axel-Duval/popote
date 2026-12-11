export type Handler = (request: Request) => Promise<Response>

export class Client {
  cookie = ""
  readonly handler: Handler
  constructor(handler: Handler) {
    this.handler = handler
  }

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const isBinary = body instanceof Uint8Array
    const response = await this.handler(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          ...(this.cookie === "" ? {} : { cookie: this.cookie }),
          ...(body === undefined ? {} : { "content-type": isBinary ? "image/jpeg" : "application/json" }),
          ...headers
        },
        body: body === undefined ? undefined : isBinary ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body)
      })
    )
    const setCookie = response.headers.get("set-cookie")
    if (setCookie !== null) this.cookie = setCookie.split(";")[0]!.endsWith("=") ? "" : setCookie.split(";")[0]!
    const text = await response.arrayBuffer()
    const contentType = response.headers.get("content-type") ?? ""
    const json = contentType.includes("json") && text.byteLength > 0 ? JSON.parse(new TextDecoder().decode(text)) : undefined
    return { status: response.status, json, bytes: new Uint8Array(text), headers: response.headers }
  }
}

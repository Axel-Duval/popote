export type Handler = (request: Request) => Promise<Response>

// Plays a browser against the app: it keeps the cookies the server sets (an empty or expired cookie is dropped) and sends them all back. Cookie paths are not honored.
export class Client {
  readonly cookies = new Map<string, string>()
  readonly handler: Handler
  constructor(handler: Handler) {
    this.handler = handler
  }

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const isBinary = body instanceof Uint8Array
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ")
    const response = await this.handler(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          ...(cookie === "" ? {} : { cookie }),
          ...(body === undefined ? {} : { "content-type": isBinary ? "image/jpeg" : "application/json" }),
          ...headers
        },
        body: body === undefined ? undefined : isBinary ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body)
      })
    )
    for (const header of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = header.split(";")
      const separator = pair.indexOf("=")
      const name = pair.slice(0, separator).trim()
      const value = pair.slice(separator + 1).trim()
      const expired = attributes.some((attribute) => {
        const [key = "", date = ""] = attribute.trim().split("=")
        return (key.toLowerCase() === "max-age" && Number(date) <= 0) || (key.toLowerCase() === "expires" && Date.parse(date) <= Date.now())
      })
      if (value === "" || expired) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    const text = await response.arrayBuffer()
    const contentType = response.headers.get("content-type") ?? ""
    const json = contentType.includes("json") && text.byteLength > 0 ? JSON.parse(new TextDecoder().decode(text)) : undefined
    return { status: response.status, json, bytes: new Uint8Array(text), headers: response.headers }
  }
}

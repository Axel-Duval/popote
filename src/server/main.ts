import { NodeFileSystem, NodeHttpServer, NodePath, NodeRuntime } from "@effect/platform-node"
import { Effect, FileSystem, Layer, Path } from "effect"
import { HttpRouter } from "effect/http"
import { createServer } from "node:http"
import { makeAppLayer } from "./App.ts"
import { AppConfig } from "./Config.ts"

const Server = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* AppConfig
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* fs.makeDirectory(config.dataDir, { recursive: true })
    const databaseFile = path.join(config.dataDir, "popote.db")
    const webDir = path.resolve(config.webDir)
    const hasWeb = yield* fs.exists(path.join(webDir, "index.html"))
    if (!hasWeb) yield* Effect.logWarning(`No web build found in ${webDir}, serving the API only`)

    const app = makeAppLayer({
      databaseFile,
      secureCookies: config.secureCookies,
      ai: config.ai,
      webDir: hasWeb ? webDir : undefined
    })

    return HttpRouter.serve(app).pipe(Layer.provide(NodeHttpServer.layer(createServer, { port: config.port, host: "0.0.0.0" })))
  })
).pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)))

Layer.launch(Server).pipe(NodeRuntime.runMain)

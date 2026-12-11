import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { fileURLToPath } from "node:url"
import { defineConfig, loadEnv } from "vite"

const rootDir = fileURLToPath(new URL("..", import.meta.url))

export default defineConfig(({ mode }) => {
  // The dev proxy targets the API port from the environment or the root .env, like the server does.
  const port = process.env.PORT ?? loadEnv(mode, rootDir, "").PORT ?? "4242"
  return {
    root: fileURLToPath(new URL(".", import.meta.url)),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@shared": fileURLToPath(new URL("../src/shared", import.meta.url)) }
    },
    server: {
      proxy: { "/api": `http://localhost:${port}` }
    },
    build: { outDir: "dist", emptyOutDir: true, target: "es2022" }
  }
})

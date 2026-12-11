import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Web modules import shared code through the same alias as the Vite build.
export default defineConfig({
  resolve: { alias: { "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)) } }
})

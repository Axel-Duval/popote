import "@fontsource-variable/nunito"
import "@fontsource-variable/pixelify-sans"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { registerServiceWorker } from "./lib/serviceWorker.ts"
import "./styles.css"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", registerServiceWorker)
}

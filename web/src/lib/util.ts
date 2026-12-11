import { useEffect, useState } from "react"
import { translate } from "../i18n/index.tsx"

export const useOnline = (): boolean => {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])
  return online
}

// Keeps the screen on while mounted. The browser drops the lock whenever the page is hidden, so it is re-acquired on return.
export const useWakeLock = (): void => {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return
    let sentinel: WakeLockSentinel | null = null
    let pending = false
    let disposed = false
    const acquire = async () => {
      if (disposed || pending || document.visibilityState !== "visible" || (sentinel !== null && !sentinel.released)) return
      pending = true
      try {
        const lock = await navigator.wakeLock.request("screen")
        if (disposed) void lock.release()
        else sentinel = lock
      } catch {
        // Refused (battery saver, unsupported context): the screen simply follows the system timeout.
      } finally {
        pending = false
      }
    }
    const onVisibilityChange = () => void acquire()
    void acquire()
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      disposed = true
      document.removeEventListener("visibilitychange", onVisibilityChange)
      void sentinel?.release()
    }
  }, [])
}

export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : translate("errors.unexpected"))

export const downloadFile = (filename: string, content: BlobPart, type: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers start reading the file after the click returns: releasing it at once can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const slugify = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || translate("common.slugFallback")

const MAX_DIMENSION = 1600

// Photos are always sent as JPEG, which keeps uploads small and is what the server accepts.
export const resizeToJpeg = async (file: Blob): Promise<Blob> => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  const ratio = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * ratio)
  canvas.height = Math.round(bitmap.height * ratio)
  const context = canvas.getContext("2d")
  if (context === null) throw new Error(translate("errors.imageProcessing"))
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob === null ? reject(new Error(translate("errors.imageProcessing"))) : resolve(blob)), "image/jpeg", 0.85)
  })
}

// crypto.randomUUID is unavailable on plain-HTTP origins, getRandomValues is not.
export const newStepId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("")

export const blobToBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export const base64ToBlob = (base64: string, type: string): Blob =>
  new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type })

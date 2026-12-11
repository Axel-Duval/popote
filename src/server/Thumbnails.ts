import { Effect } from "effect"
import sharp from "sharp"

export const THUMBNAIL_MAX_SIDE = 640
const THUMBNAIL_QUALITY = 80
// Refuses images that would need too much memory to decode (a JPEG is at most 8 MB, but can claim any size).
const MAX_INPUT_PIXELS = 50_000_000

// Reading and encoding happen off the event loop, in libvips' own threads.
sharp.cache(false)

// A JPEG that fits in THUMBNAIL_MAX_SIDE on its long side, upright (EXIF orientation applied, metadata dropped).
export const makeThumbnail = (bytes: Uint8Array) =>
  Effect.tryPromise(() =>
    sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: THUMBNAIL_MAX_SIDE, height: THUMBNAIL_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: THUMBNAIL_QUALITY, mozjpeg: true })
      .toBuffer()
  )

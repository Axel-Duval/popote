import sharp from "sharp"

// A real JPEG with photo-like content (blurred noise), `orientation` being the EXIF orientation tag.
export const makeJpeg = (width: number, height: number, orientation?: number) =>
  sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } })
    .blur(1.2)
    .jpeg({ quality: 85 })
    .withMetadata(orientation === undefined ? {} : { orientation })
    .toBuffer()
    .then((buffer) => new Uint8Array(buffer))

export const dimensions = async (jpeg: Uint8Array) => {
  const { width, height, format } = await sharp(jpeg).metadata()
  return { width, height, format }
}

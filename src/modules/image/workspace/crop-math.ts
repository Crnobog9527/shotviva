// The photo crop (Owner 2026-12-09): the user zooms into the part of the photo that holds one
// serving or a few pieces. The frame keeps the photo's own aspect ratio, so "Original" output
// sizing and the ratio picker behave as before; only zoom (≥ 1) and the frame's centre change.
// Centre is in 0..1 of the photo's width and height.

export const MAX_ZOOM = 4

export type Centre = { x: number; y: number }
export type Rect = { left: number; top: number; width: number; height: number }

// The cut-out's short side never drops below this: a tiny crop gives the model too few pixels
// to read the food from.
export const MIN_CROP_EDGE = 512

export const clampZoom = (zoom: number, max = MAX_ZOOM) => Math.min(Math.max(1, max), Math.max(1, Number.isFinite(zoom) ? zoom : 1))

// The most a photo of width × height may be zoomed: up to MAX_ZOOM, as long as the frame's short
// side stays at least MIN_CROP_EDGE pixels. A photo already that small cannot be zoomed (1).
export const maxZoomFor = (width: number, height: number) => Math.min(MAX_ZOOM, Math.max(1, Math.min(width, height) / MIN_CROP_EDGE))

// The frame may not leave the photo: at zoom z it covers 1/z of each side.
export function clampCentre(centre: Centre, zoom: number): Centre {
  const half = 1 / (2 * clampZoom(zoom))
  const clamp = (value: number) => Math.min(1 - half, Math.max(half, value))
  return { x: clamp(centre.x), y: clamp(centre.y) }
}

// A drag of (dx, dy) screen pixels over a frame `frameWidth` × `frameHeight` px wide moves the
// photo with the finger, so the centre moves the other way.
export function panCentre(centre: Centre, zoom: number, dx: number, dy: number, frameWidth: number, frameHeight: number): Centre {
  const z = clampZoom(zoom)
  return clampCentre({ x: centre.x - dx / (frameWidth * z), y: centre.y - dy / (frameHeight * z) }, z)
}

// The source rectangle in the photo's pixels, rounded and kept inside the photo.
export function cropRect(width: number, height: number, zoom: number, centre: Centre): Rect {
  const z = clampZoom(zoom)
  const c = clampCentre(centre, z)
  const w = Math.max(1, Math.round(width / z))
  const h = Math.max(1, Math.round(height / z))
  const left = Math.min(width - w, Math.max(0, Math.round(c.x * width - w / 2)))
  const top = Math.min(height - h, Math.max(0, Math.round(c.y * height - h / 2)))
  return { left, top, width: w, height: h }
}

// Where the photo sits inside the frame, as CSS percentages of the frame.
export function photoPlacement(zoom: number, centre: Centre) {
  const z = clampZoom(zoom)
  const c = clampCentre(centre, z)
  return { size: z * 100, left: (0.5 - c.x * z) * 100, top: (0.5 - c.y * z) * 100 }
}

// No crop at all (zoom 1): keep the original file and skip a second upload.
export const isWholePhoto = (zoom: number) => clampZoom(zoom) <= 1.001

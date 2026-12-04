import type { SelectionMask } from './selection'

export type RegionMaskResult = {
  mask: Uint8Array
  x: number
  y: number
  width: number
  height: number
  count: number
}

/** Converts `#RRGGBB` hex color string into `[r, g, b]` bytes. */
export function hexToRgbBytes(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [0, 0, 0]
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  ]
}

/**
 * Computes a pixel-accurate cropped region mask for bucket fill or magic-wand selection.
 * Pure TypeScript (zero DOM/React/Tauri dependencies).
 */
export function computeRegionMask(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  tolerance: number,
  contiguous: boolean,
  clipMask?: Uint8Array | null,
): RegionMaskResult | null {
  if (width <= 0 || height <= 0) return null
  const sx = Math.floor(seedX)
  const sy = Math.floor(seedY)
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return null

  const total = width * height
  const seedPixelIdx = sy * width + sx
  if (clipMask && clipMask[seedPixelIdx] === 0) return null

  const clampedTol = Math.min(100, Math.max(0, tolerance))
  const maxDelta = Math.round((clampedTol / 100) * 255)

  const seedOffset = seedPixelIdx * 4
  const tr = pixels[seedOffset]
  const tg = pixels[seedOffset + 1]
  const tb = pixels[seedOffset + 2]
  const ta = pixels[seedOffset + 3]

  const isMatch = (pixelIdx: number): boolean => {
    if (clipMask && clipMask[pixelIdx] === 0) return false
    const off = pixelIdx * 4
    const a = pixels[off + 3]
    if (ta === 0) {
      return a <= maxDelta
    }
    return (
      Math.abs(pixels[off] - tr) <= maxDelta &&
      Math.abs(pixels[off + 1] - tg) <= maxDelta &&
      Math.abs(pixels[off + 2] - tb) <= maxDelta &&
      Math.abs(a - ta) <= maxDelta
    )
  }

  const selected = new Uint8Array(total)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let count = 0

  if (contiguous) {
    let stack = new Int32Array(Math.min(total, 65536))
    let sp = 0
    stack[sp++] = seedPixelIdx

    const pushSeed = (idx: number) => {
      if (sp >= stack.length) {
        const grown = new Int32Array(Math.min(total, stack.length * 2))
        grown.set(stack)
        stack = grown
      }
      stack[sp++] = idx
    }

    while (sp > 0) {
      const curr = stack[--sp]
      if (selected[curr]) continue

      const y = Math.floor(curr / width)
      const rowStart = y * width
      let x = curr - rowStart

      while (x > 0 && !selected[rowStart + x - 1] && isMatch(rowStart + x - 1)) {
        x--
      }

      let spanAbove = false
      let spanBelow = false

      while (x < width) {
        const idx = rowStart + x
        if (selected[idx] || !isMatch(idx)) break

        selected[idx] = 255
        count++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y

        if (y > 0) {
          const up = idx - width
          const upMatch = !selected[up] && isMatch(up)
          if (!spanAbove && upMatch) {
            pushSeed(up)
            spanAbove = true
          } else if (spanAbove && !upMatch) {
            spanAbove = false
          }
        }

        if (y < height - 1) {
          const down = idx + width
          const downMatch = !selected[down] && isMatch(down)
          if (!spanBelow && downMatch) {
            pushSeed(down)
            spanBelow = true
          } else if (spanBelow && !downMatch) {
            spanBelow = false
          }
        }

        x++
      }
    }
  } else {
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width
      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x
        if (!isMatch(idx)) continue
        selected[idx] = 255
        count++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (count === 0 || maxX < minX || maxY < minY) return null

  const boundsW = maxX - minX + 1
  const boundsH = maxY - minY + 1
  const mask = new Uint8Array(boundsW * boundsH)

  for (let row = 0; row < boundsH; row++) {
    const srcStart = (minY + row) * width + minX
    mask.set(selected.subarray(srcStart, srcStart + boundsW), row * boundsW)
  }

  return {
    mask,
    x: minX,
    y: minY,
    width: boundsW,
    height: boundsH,
    count,
  }
}

/** Builds an RGBA pixel buffer filling every active mask pixel with the given color and opacity. */
export function buildFillPatchFromMask(
  region: RegionMaskResult,
  fillHex: string,
  opacity = 1,
): Uint8ClampedArray {
  const [r, g, b] = hexToRgbBytes(fillHex)
  const alpha = Math.min(255, Math.max(0, Math.round(opacity * 255)))
  const out = new Uint8ClampedArray(region.width * region.height * 4)

  for (let i = 0; i < region.mask.length; i++) {
    if (region.mask[i] === 0) continue
    const off = i * 4
    out[off] = r
    out[off + 1] = g
    out[off + 2] = b
    out[off + 3] = alpha
  }

  return out
}

/**
 * Generates a compact SVG path of all boundary edges around a SelectionMask,
 * supporting holes and disconnected islands cleanly.
 */
export function buildMaskOutlinePath(mask: SelectionMask): string {
  const { x: ox, y: oy, width: w, height: h, data } = mask
  if (w <= 0 || h <= 0) return ''

  const segments: string[] = []

  // Merge top and bottom horizontal boundary runs
  for (let r = 0; r < h; r++) {
    const rowOff = r * w
    let c = 0
    while (c < w) {
      const isTopEdge =
        data[rowOff + c] > 0 && (r === 0 || data[rowOff - w + c] === 0)
      if (!isTopEdge) {
        c++
        continue
      }
      const startC = c
      while (
        c < w &&
        data[rowOff + c] > 0 &&
        (r === 0 || data[rowOff - w + c] === 0)
      ) {
        c++
      }
      segments.push(`M${ox + startC} ${oy + r}H${ox + c}`)
    }

    c = 0
    while (c < w) {
      const isBottomEdge =
        data[rowOff + c] > 0 && (r === h - 1 || data[rowOff + w + c] === 0)
      if (!isBottomEdge) {
        c++
        continue
      }
      const startC = c
      while (
        c < w &&
        data[rowOff + c] > 0 &&
        (r === h - 1 || data[rowOff + w + c] === 0)
      ) {
        c++
      }
      segments.push(`M${ox + startC} ${oy + r + 1}H${ox + c}`)
    }
  }

  // Merge left and right vertical boundary runs
  for (let c = 0; c < w; c++) {
    let r = 0
    while (r < h) {
      const isLeftEdge =
        data[r * w + c] > 0 && (c === 0 || data[r * w + c - 1] === 0)
      if (!isLeftEdge) {
        r++
        continue
      }
      const startR = r
      while (
        r < h &&
        data[r * w + c] > 0 &&
        (c === 0 || data[r * w + c - 1] === 0)
      ) {
        r++
      }
      segments.push(`M${ox + c} ${oy + startR}V${oy + r}`)
    }

    r = 0
    while (r < h) {
      const isRightEdge =
        data[r * w + c] > 0 && (c === w - 1 || data[r * w + c + 1] === 0)
      if (!isRightEdge) {
        r++
        continue
      }
      const startR = r
      while (
        r < h &&
        data[r * w + c] > 0 &&
        (c === w - 1 || data[r * w + c + 1] === 0)
      ) {
        r++
      }
      segments.push(`M${ox + c + 1} ${oy + startR}V${oy + r}`)
    }
  }

  return segments.join('')
}

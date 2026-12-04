import { MAX_CANVAS_DIMENSION } from './document'

export type UpscaleFactor = 2 | 3 | 4
export type UpscaleAlgorithm = 'illustration' | 'photo' | 'pixel'

export type UpscaleResult = {
  width: number
  height: number
  pixels: Uint8ClampedArray
}

export type PixelBounds = {
  x: number
  y: number
  width: number
  height: number
}

function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

function clampCoord(v: number, max: number): number {
  if (v < 0) return 0
  if (v >= max) return max - 1
  return v
}

/** Computes target dimensions and checks against AVE's maximum document limit (`6000 px`). */
export function computeUpscaledDimensions(
  width: number,
  height: number,
  factor: UpscaleFactor,
): { width: number; height: number; exceedsLimit: boolean } {
  const safeW = Math.max(1, Math.round(width))
  const safeH = Math.max(1, Math.round(height))
  const outW = safeW * factor
  const outH = safeH * factor
  return {
    width: outW,
    height: outH,
    exceedsLimit: outW > MAX_CANVAS_DIMENSION || outH > MAX_CANVAS_DIMENSION,
  }
}

/** Finds tightest bounding box enclosing non-transparent (`alpha > 0`) pixels. */
export function findOpaqueBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): PixelBounds | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      if (pixels[(rowOff + x) * 4 + 3] === 0) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }

  if (maxX < minX || maxY < minY) return null
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  }
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-6) return 1
  const pix = Math.PI * x
  return Math.sin(pix) / pix
}

function lanczos3Weight(d: number): number {
  const ad = Math.abs(d)
  if (ad >= 3) return 0
  return sinc(ad) * sinc(ad / 3)
}

function catmullRomWeight(d: number): number {
  const x = Math.abs(d)
  if (x >= 2) return 0
  const x2 = x * x
  const x3 = x2 * x
  if (x < 1) {
    return 1.5 * x3 - 2.5 * x2 + 1
  }
  return -0.5 * x3 + 2.5 * x2 - 4 * x + 2
}

type TapTable = {
  span: number
  indices: Int32Array
  weights: Float32Array
}

function buildTapTable(
  srcLen: number,
  dstLen: number,
  radius: number,
  kernel: (d: number) => number,
): TapTable {
  const span = radius * 2
  const indices = new Int32Array(dstLen * span)
  const weights = new Float32Array(dstLen * span)
  const scale = srcLen / dstLen

  for (let i = 0; i < dstLen; i++) {
    const srcCenter = (i + 0.5) * scale - 0.5
    const start = Math.floor(srcCenter) - radius + 1
    let wSum = 0
    const rowOff = i * span

    for (let k = 0; k < span; k++) {
      const samplePos = start + k
      const w = kernel(srcCenter - samplePos)
      indices[rowOff + k] = clampCoord(samplePos, srcLen)
      weights[rowOff + k] = w
      wSum += w
    }

    if (Math.abs(wSum) > 1e-6) {
      for (let k = 0; k < span; k++) {
        weights[rowOff + k] /= wSum
      }
    } else {
      weights[rowOff + radius - 1] = 1
    }
  }

  return { span, indices, weights }
}

/**
 * Separable 2-pass premultiplied-alpha convolution resampler.
 * Avoids black-halo bleeding along transparent lineart and soft edges.
 */
function resampleSeparable(
  pixels: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  radius: number,
  kernel: (d: number) => number,
): Uint8ClampedArray {
  const horiz = buildTapTable(srcW, dstW, radius, kernel)
  const vert = buildTapTable(srcH, dstH, radius, kernel)

  // Intermediate buffer: srcH rows of dstW premultiplied float RGBA
  const tmp = new Float32Array(dstW * srcH * 4)
  const hSpan = horiz.span

  for (let y = 0; y < srcH; y++) {
    const srcRowOff = y * srcW
    const tmpRowOff = y * dstW
    for (let dx = 0; dx < dstW; dx++) {
      const tOff = dx * hSpan
      let pr = 0
      let pg = 0
      let pb = 0
      let pa = 0
      for (let k = 0; k < hSpan; k++) {
        const w = horiz.weights[tOff + k]
        if (w === 0) continue
        const sOff = (srcRowOff + horiz.indices[tOff + k]) * 4
        const a = pixels[sOff + 3] / 255
        if (a > 0) {
          pr += pixels[sOff] * a * w
          pg += pixels[sOff + 1] * a * w
          pb += pixels[sOff + 2] * a * w
          pa += a * w
        }
      }
      const outOff = (tmpRowOff + dx) * 4
      tmp[outOff] = pr
      tmp[outOff + 1] = pg
      tmp[outOff + 2] = pb
      tmp[outOff + 3] = pa
    }
  }

  const out = new Uint8ClampedArray(dstW * dstH * 4)
  const vSpan = vert.span

  for (let dy = 0; dy < dstH; dy++) {
    const vOff = dy * vSpan
    const outRowOff = dy * dstW
    for (let dx = 0; dx < dstW; dx++) {
      let pr = 0
      let pg = 0
      let pb = 0
      let pa = 0
      for (let k = 0; k < vSpan; k++) {
        const w = vert.weights[vOff + k]
        if (w === 0) continue
        const tIdx = (vert.indices[vOff + k] * dstW + dx) * 4
        pr += tmp[tIdx] * w
        pg += tmp[tIdx + 1] * w
        pb += tmp[tIdx + 2] * w
        pa += tmp[tIdx + 3] * w
      }

      const oOff = (outRowOff + dx) * 4
      const clampedA = Math.min(1, Math.max(0, pa))
      const byteA = clampByte(clampedA * 255)
      if (byteA === 0 || clampedA <= 1e-4) {
        out[oOff] = 0
        out[oOff + 1] = 0
        out[oOff + 2] = 0
        out[oOff + 3] = 0
      } else {
        out[oOff] = clampByte(pr / clampedA)
        out[oOff + 1] = clampByte(pg / clampedA)
        out[oOff + 2] = clampByte(pb / clampedA)
        out[oOff + 3] = byteA
      }
    }
  }

  return out
}

/**
 * Edge-clamped 3x3 unsharp mask: boosts edge micro-contrast cleanly while clamping
 * within local min/max bounds so high-contrast lineart never gains halo ringing.
 */
function applyClampedUnsharp(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): Uint8ClampedArray {
  if (amount <= 0.01 || width < 3 || height < 3) return pixels
  const gain = amount * 0.9
  const out = new Uint8ClampedArray(pixels)

  for (let y = 1; y < height - 1; y++) {
    const row = y * width
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x
      const off = idx * 4
      const a = pixels[off + 3]
      if (a < 8) continue

      for (let c = 0; c < 3; c++) {
        const center = pixels[off + c]
        let sum = 0
        let minV = center
        let maxV = center
        let n = 0

        for (let dy = -1; dy <= 1; dy++) {
          const nRow = (y + dy) * width
          for (let dx = -1; dx <= 1; dx++) {
            const nOff = (nRow + x + dx) * 4
            if (pixels[nOff + 3] < 8) continue
            const v = pixels[nOff + c]
            sum += v
            n++
            if (v < minV) minV = v
            if (v > maxV) maxV = v
          }
        }

        if (n <= 1) continue
        const blur = sum / n
        const detail = center - blur
        const sharpened = center + detail * gain
        // Clamp inside local 3x3 envelope to avoid overshoot halo rings.
        out[off + c] = clampByte(Math.min(maxV, Math.max(minV, sharpened)))
      }
    }
  }

  return out
}

function sameRgba(pixels: Uint8ClampedArray, idx1: number, idx2: number): boolean {
  const o1 = idx1 * 4
  const o2 = idx2 * 4
  return (
    pixels[o1] === pixels[o2] &&
    pixels[o1 + 1] === pixels[o2 + 1] &&
    pixels[o1 + 2] === pixels[o2 + 2] &&
    pixels[o1 + 3] === pixels[o2 + 3]
  )
}

function writePx(
  dst: Uint8ClampedArray,
  dstOff: number,
  src: Uint8ClampedArray,
  srcIdx: number,
) {
  const sOff = srcIdx * 4
  dst[dstOff] = src[sOff]
  dst[dstOff + 1] = src[sOff + 1]
  dst[dstOff + 2] = src[sOff + 2]
  dst[dstOff + 3] = src[sOff + 3]
}

/** Authentic Scale2x (EPX) pixel-art scaler — zero color blending, smooths diagonals. */
function scale2xRgba(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): UpscaleResult {
  const outW = width * 2
  const outH = height * 2
  const out = new Uint8ClampedArray(outW * outH * 4)

  for (let y = 0; y < height; y++) {
    const upY = y > 0 ? y - 1 : 0
    const downY = y + 1 < height ? y + 1 : height - 1
    for (let x = 0; x < width; x++) {
      const leftX = x > 0 ? x - 1 : 0
      const rightX = x + 1 < width ? x + 1 : width - 1

      const pIdx = y * width + x
      const aIdx = upY * width + x
      const bIdx = y * width + rightX
      const cIdx = downY * width + x
      const dIdx = y * width + leftX

      const ab = sameRgba(pixels, aIdx, bIdx)
      const ac = sameRgba(pixels, aIdx, cIdx)
      const db = sameRgba(pixels, dIdx, bIdx)
      const da = sameRgba(pixels, dIdx, aIdx)
      const cd = sameRgba(pixels, cIdx, dIdx)
      const bc = sameRgba(pixels, bIdx, cIdx)

      let e0Idx = pIdx
      let e1Idx = pIdx
      let e2Idx = pIdx
      let e3Idx = pIdx
      if (!ac && !db) {
        if (da) e0Idx = dIdx
        if (ab) e1Idx = bIdx
        if (cd) e2Idx = dIdx
        if (bc) e3Idx = bIdx
      }

      const row0 = (y * 2) * outW + x * 2
      const row1 = (y * 2 + 1) * outW + x * 2
      writePx(out, row0 * 4, pixels, e0Idx)
      writePx(out, (row0 + 1) * 4, pixels, e1Idx)
      writePx(out, row1 * 4, pixels, e2Idx)
      writePx(out, (row1 + 1) * 4, pixels, e3Idx)
    }
  }

  return { width: outW, height: outH, pixels: out }
}

function nearestScaleRgba(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  factor: number,
): UpscaleResult {
  const outW = width * factor
  const outH = height * factor
  const out = new Uint8ClampedArray(outW * outH * 4)

  for (let y = 0; y < outH; y++) {
    const sy = Math.floor(y / factor)
    const sRow = sy * width
    const dRow = y * outW
    for (let x = 0; x < outW; x++) {
      const sx = Math.floor(x / factor)
      writePx(out, (dRow + x) * 4, pixels, sRow + sx)
    }
  }

  return { width: outW, height: outH, pixels: out }
}

/**
 * Pure TypeScript offline upscale engine (`2x / 3x / 4x`):
 * - `illustration`: Lanczos-3 premultiplied resample + halo-free clamped sharpen
 * - `photo`: Catmull-Rom Bicubic resample + subtle detail recovery
 * - `pixel`: EPX Scale2x (`2x` & iterated `4x`) and crisp integer nearest (`3x`)
 */
export function upscaleRgba(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  factor: UpscaleFactor,
  algorithm: UpscaleAlgorithm,
  sharpen = 0.3,
): UpscaleResult {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const outW = w * factor
  const outH = h * factor

  if (pixels.length < w * h * 4) {
    return { width: outW, height: outH, pixels: new Uint8ClampedArray(outW * outH * 4) }
  }

  if (algorithm === 'pixel') {
    if (factor === 2) return scale2xRgba(pixels, w, h)
    if (factor === 4) {
      const mid = scale2xRgba(pixels, w, h)
      return scale2xRgba(mid.pixels, mid.width, mid.height)
    }
    return nearestScaleRgba(pixels, w, h, factor)
  }

  const clampSharpen = Math.min(1, Math.max(0, sharpen))
  if (algorithm === 'illustration') {
    const resampled = resampleSeparable(pixels, w, h, outW, outH, 3, lanczos3Weight)
    return {
      width: outW,
      height: outH,
      pixels: applyClampedUnsharp(resampled, outW, outH, clampSharpen),
    }
  }

  // algorithm === 'photo'
  const resampled = resampleSeparable(pixels, w, h, outW, outH, 2, catmullRomWeight)
  return {
    width: outW,
    height: outH,
    pixels: applyClampedUnsharp(resampled, outW, outH, clampSharpen * 0.7),
  }
}

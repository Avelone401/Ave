import { MAX_CANVAS_DIMENSION } from './document'

export type UpscaleFactor = 2 | 3 | 4
export type UpscaleAlgorithm =
  | 'illustration'
  | 'photo'
  | 'pixel'
  | 'ai-anime'
  | 'ai-photo'

/** Returns true when `algorithm` runs the local neural Real-ESRGAN ONNX upscaler. */
export function isAiUpscaleAlgorithm(
  algorithm: UpscaleAlgorithm,
): algorithm is 'ai-anime' | 'ai-photo' {
  return algorithm === 'ai-anime' || algorithm === 'ai-photo'
}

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

/** Separable Lanczos-3 resampler exported for AI alpha & supersampling passes. */
export function resampleRgbaLanczos(
  pixels: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8ClampedArray {
  return resampleSeparable(pixels, srcW, srcH, dstW, dstH, 3, lanczos3Weight)
}

/**
 * Edge-preserving 3x3 bilateral denoise: smooths JPEG blocking & flat-area noise
 * while keeping ink outlines and sharp boundaries intact.
 */
function bilateralDenoiseRgba(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
): Uint8ClampedArray {
  const s = Math.min(1, Math.max(0, strength))
  if (s <= 0.02 || width < 3 || height < 3) return pixels
  const sigmaColor = 8 + s * 36
  const invTwoSigmaSq = 1 / (2 * sigmaColor * sigmaColor)
  const out = new Uint8ClampedArray(pixels)

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - 1)
    const y1 = Math.min(height - 1, y + 1)
    for (let x = 0; x < width; x++) {
      const off = (y * width + x) * 4
      if (pixels[off + 3] < 8) continue

      const cr = pixels[off]
      const cg = pixels[off + 1]
      const cb = pixels[off + 2]
      const x0 = Math.max(0, x - 1)
      const x1 = Math.min(width - 1, x + 1)

      let sumR = 0
      let sumG = 0
      let sumB = 0
      let wSum = 0

      for (let ny = y0; ny <= y1; ny++) {
        const rowOff = ny * width
        const dyZero = ny === y
        for (let nx = x0; nx <= x1; nx++) {
          const nOff = (rowOff + nx) * 4
          if (pixels[nOff + 3] < 16) continue
          const dr = pixels[nOff] - cr
          const dg = pixels[nOff + 1] - cg
          const db = pixels[nOff + 2] - cb
          const colorDistSq = (dr * dr + dg * dg + db * db) / 3
          const spatialW = dyZero || nx === x ? 1 : 0.7
          const w = spatialW * Math.exp(-colorDistSq * invTwoSigmaSq)
          sumR += pixels[nOff] * w
          sumG += pixels[nOff + 1] * w
          sumB += pixels[nOff + 2] * w
          wSum += w
        }
      }

      if (wSum > 1e-5) {
        out[off] = clampByte(sumR / wSum)
        out[off + 1] = clampByte(sumG / wSum)
        out[off + 2] = clampByte(sumB / wSum)
      }
    }
  }

  return out
}

/**
 * Anime4K-inspired Push-Grad & Thin-Lines refiner:
 * narrows blurred ramp edges toward their sharper neighbors on opaque interior pixels
 * while leaving transparent boundaries untouched (zero dark-halo bleeding).
 */
function applyAnime4kRefine(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  factor: UpscaleFactor,
): Uint8ClampedArray {
  const s = Math.min(1, Math.max(0, strength))
  if (s <= 0.02 || width < 3 || height < 3) return pixels

  const passes = factor >= 3 ? 2 : 1
  const pushStrength = Math.min(0.62, 0.22 + s * 0.36)
  let current = new Uint8ClampedArray(pixels)
  const total = width * height
  const luma = new Float32Array(total)
  const grad = new Float32Array(total)

  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < total; i++) {
      const off = i * 4
      luma[i] = 0.299 * current[off] + 0.587 * current[off + 1] + 0.114 * current[off + 2]
    }
    for (let y = 1; y < height - 1; y++) {
      const row = y * width
      for (let x = 1; x < width - 1; x++) {
        const i = row + x
        const gx =
          -luma[i - width - 1] +
          luma[i - width + 1] -
          2 * luma[i - 1] +
          2 * luma[i + 1] -
          luma[i + width - 1] +
          luma[i + width + 1]
        const gy =
          -luma[i - width - 1] -
          2 * luma[i - width] -
          luma[i - width + 1] +
          luma[i + width - 1] +
          2 * luma[i + width] +
          luma[i + width + 1]
        grad[i] = Math.hypot(gx, gy) * 0.25
      }
    }

    const next = new Uint8ClampedArray(current)
    for (let y = 1; y < height - 1; y++) {
      const row = y * width
      for (let x = 1; x < width - 1; x++) {
        const i = row + x
        const off = i * 4
        if (current[off + 3] < 200) continue
        // Protect alpha edges from bleeding into interior
        if (
          current[(i - 1) * 4 + 3] < 200 ||
          current[(i + 1) * 4 + 3] < 200 ||
          current[(i - width) * 4 + 3] < 200 ||
          current[(i + width) * 4 + 3] < 200
        ) {
          continue
        }

        const cG = grad[i]
        if (cG < 6) continue

        // Compare 4 opposite neighbor pairs; push ramp pixels toward lighter/darker sharp side.
        const pairs: Array<[number, number]> = [
          [i - width, i + width],
          [i - 1, i + 1],
          [i - width - 1, i + width + 1],
          [i - width + 1, i + width - 1],
        ]

        let bestIdx = -1
        let bestScore = cG
        for (const [a, b] of pairs) {
          const ga = grad[a]
          const gb = grad[b]
          // Candidate lies on a monotonic edge ramp between a and b; snap toward lower-gradient plateau
          const la = luma[a]
          const lb = luma[b]
          const lc = luma[i]
          const between = (lc >= la && lc <= lb) || (lc >= lb && lc <= la)
          if (!between || Math.abs(la - lb) < 8) continue
          const sharper = ga <= gb ? a : b
          const minPairGrad = Math.min(ga, gb)
          if (minPairGrad < bestScore) {
            bestScore = minPairGrad
            bestIdx = sharper
          }
        }

        if (bestIdx >= 0) {
          const bOff = bestIdx * 4
          const mix = pushStrength * Math.min(1, cG / 45)
          next[off] = clampByte(current[off] * (1 - mix) + current[bOff] * mix)
          next[off + 1] = clampByte(current[off + 1] * (1 - mix) + current[bOff + 1] * mix)
          next[off + 2] = clampByte(current[off + 2] * (1 - mix) + current[bOff + 2] * mix)
        }
      }
    }
    current = next
  }

  return current
}

/**
 * Iterative Back-Projection (IBP) for photography & painterly detail recovery:
 * downsamples the upscaled buffer back to source resolution, computes the lost high-frequency
 * error, and injects a clamped residual back into opaque interior pixels.
 */
function applyIterativeBackProjection(
  orig: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  upscaled: Uint8ClampedArray,
  dstW: number,
  dstH: number,
  iterations = 2,
): Uint8ClampedArray {
  if (dstW <= srcW || dstH <= srcH || srcW < 2 || srcH < 2) return upscaled
  const cur = new Uint8ClampedArray(upscaled)
  const scaleX = dstW / srcW
  const scaleY = dstH / srcH
  const errR = new Float32Array(srcW * srcH)
  const errG = new Float32Array(srcW * srcH)
  const errB = new Float32Array(srcW * srcH)

  for (let iter = 0; iter < iterations; iter++) {
    for (let sy = 0; sy < srcH; sy++) {
      const y0 = Math.floor(sy * scaleY)
      const y1 = Math.max(y0 + 1, Math.min(dstH, Math.floor((sy + 1) * scaleY)))
      for (let sx = 0; sx < srcW; sx++) {
        const sIdx = sy * srcW + sx
        const sOff = sIdx * 4
        if (orig[sOff + 3] < 220) {
          errR[sIdx] = 0
          errG[sIdx] = 0
          errB[sIdx] = 0
          continue
        }
        const x0 = Math.floor(sx * scaleX)
        const x1 = Math.max(x0 + 1, Math.min(dstW, Math.floor((sx + 1) * scaleX)))

        let sumR = 0
        let sumG = 0
        let sumB = 0
        let count = 0
        for (let dy = y0; dy < y1; dy++) {
          const rowOff = dy * dstW
          for (let dx = x0; dx < x1; dx++) {
            const dOff = (rowOff + dx) * 4
            if (cur[dOff + 3] < 220) continue
            sumR += cur[dOff]
            sumG += cur[dOff + 1]
            sumB += cur[dOff + 2]
            count++
          }
        }
        if (count === 0) {
          errR[sIdx] = 0
          errG[sIdx] = 0
          errB[sIdx] = 0
          continue
        }
        errR[sIdx] = Math.max(-56, Math.min(56, orig[sOff] - sumR / count))
        errG[sIdx] = Math.max(-56, Math.min(56, orig[sOff + 1] - sumG / count))
        errB[sIdx] = Math.max(-56, Math.min(56, orig[sOff + 2] - sumB / count))
      }
    }

    const gain = 0.55
    for (let dy = 1; dy < dstH - 1; dy++) {
      const fySrc = (dy + 0.5) / scaleY - 0.5
      const y0 = clampCoord(Math.floor(fySrc), srcH)
      const y1 = clampCoord(y0 + 1, srcH)
      const fy = Math.min(1, Math.max(0, fySrc - y0))
      for (let dx = 1; dx < dstW - 1; dx++) {
        const dIdx = dy * dstW + dx
        const dOff = dIdx * 4
        if (cur[dOff + 3] < 220) continue
        if (
          cur[(dIdx - 1) * 4 + 3] < 220 ||
          cur[(dIdx + 1) * 4 + 3] < 220 ||
          cur[(dIdx - dstW) * 4 + 3] < 220 ||
          cur[(dIdx + dstW) * 4 + 3] < 220
        ) {
          continue
        }

        const fxSrc = (dx + 0.5) / scaleX - 0.5
        const x0 = clampCoord(Math.floor(fxSrc), srcW)
        const x1 = clampCoord(x0 + 1, srcW)
        const fx = Math.min(1, Math.max(0, fxSrc - x0))

        const i00 = y0 * srcW + x0
        const i10 = y0 * srcW + x1
        const i01 = y1 * srcW + x0
        const i11 = y1 * srcW + x1

        const bilerp = (arr: Float32Array) =>
          (arr[i00] * (1 - fx) + arr[i10] * fx) * (1 - fy) +
          (arr[i01] * (1 - fx) + arr[i11] * fx) * fy

        cur[dOff] = clampByte(cur[dOff] + bilerp(errR) * gain)
        cur[dOff + 1] = clampByte(cur[dOff + 1] + bilerp(errG) * gain)
        cur[dOff + 2] = clampByte(cur[dOff + 2] + bilerp(errB) * gain)
      }
    }
  }

  return cur
}

/**
 * AMD FidelityFX RCAS (Robust Contrast-Adaptive Sharpening):
 * sharpens local contrast along high-frequency edges while naturally damping high-contrast peaks
 * so ink lines and textures stay crisp without overshoot halos.
 */
function applyFsrRcas(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  sharpness: number,
  stride = 1,
): Uint8ClampedArray {
  const s = Math.min(1, Math.max(0, sharpness))
  if (s <= 0.01 || width < stride * 2 + 1 || height < stride * 2 + 1) return pixels

  const out = new Uint8ClampedArray(pixels)
  for (let y = stride; y < height - stride; y++) {
    const row = y * width
    for (let x = stride; x < width - stride; x++) {
      const idx = row + x
      const off = idx * 4
      if (pixels[off + 3] < 200) continue

      const oN = (idx - stride * width) * 4
      const oS = (idx + stride * width) * 4
      const oW = (idx - stride) * 4
      const oE = (idx + stride) * 4
      if (
        pixels[oN + 3] < 200 ||
        pixels[oS + 3] < 200 ||
        pixels[oW + 3] < 200 ||
        pixels[oE + 3] < 200
      ) {
        continue
      }

      const lumaNorm = (o: number) =>
        (0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2]) / 255

      const ln = lumaNorm(oN)
      const ls = lumaNorm(oS)
      const lw = lumaNorm(oW)
      const le = lumaNorm(oE)
      const mn4 = Math.min(ln, ls, lw, le)
      const mx4 = Math.max(ln, ls, lw, le)

      const rawW = Math.max(-0.1875, Math.min(0, -Math.min(mn4, 1 - mx4) / (4 * mx4 + 1e-4)))
      const w = rawW * s
      const norm = 1 / (1 + 4 * w)

      for (let c = 0; c < 3; c++) {
        const center = pixels[off + c]
        const nV = pixels[oN + c]
        const sV = pixels[oS + c]
        const wV = pixels[oW + c]
        const eV = pixels[oE + c]
        const sharp = (center + w * (nV + sV + wV + eV)) * norm
        const localMin = Math.min(center, nV, sV, wV, eV)
        const localMax = Math.max(center, nV, sV, wV, eV)
        out[off + c] = clampByte(Math.min(localMax + 18, Math.max(localMin - 18, sharp)))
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
 * - `illustration`: Bilateral denoise + Lanczos-3 premultiplied + Anime4K refinement + AMD FSR-RCAS
 * - `photo`: Bilateral denoise + Catmull-Rom Bicubic + Iterative Back-Projection + AMD FSR-RCAS
 * - `pixel`: EPX Scale2x (`2x` & iterated `4x`) and crisp integer nearest (`3x`)
 * (`ai-anime` & `ai-photo` run asynchronously through `aiUpscaler.ts`, falling back to fast mode if invoked sync).
 */
export function upscaleRgba(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  factor: UpscaleFactor,
  algorithm: UpscaleAlgorithm,
  sharpen = 0.55,
  denoise = 0.25,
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
  const clampDenoise = Math.min(1, Math.max(0, denoise))
  const cleanSrc = clampDenoise > 0.02 ? bilateralDenoiseRgba(pixels, w, h, clampDenoise) : pixels

  if (algorithm === 'illustration' || algorithm === 'ai-anime') {
    let out = resampleSeparable(cleanSrc, w, h, outW, outH, 3, lanczos3Weight)
    if (clampSharpen > 0.02) {
      out = applyAnime4kRefine(out, outW, outH, clampSharpen, factor)
      if (factor >= 3) {
        out = applyFsrRcas(out, outW, outH, clampSharpen * 0.75, 2)
      }
      out = applyFsrRcas(out, outW, outH, clampSharpen, 1)
    }
    return { width: outW, height: outH, pixels: out }
  }

  // 'photo' | 'ai-photo'
  let out = resampleSeparable(cleanSrc, w, h, outW, outH, 2, catmullRomWeight)
  out = applyIterativeBackProjection(cleanSrc, w, h, out, outW, outH, 2)
  if (clampSharpen > 0.02) {
    if (factor >= 3) {
      out = applyFsrRcas(out, outW, outH, clampSharpen * 0.65, 2)
    }
    out = applyFsrRcas(out, outW, outH, clampSharpen * 0.85, 1)
  }
  return { width: outW, height: outH, pixels: out }
}

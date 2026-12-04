export type EffectParamMap = Record<string, number | boolean | string | { x: number; y: number }>

export function clampByte(v: number): number {
  if (v <= 0) return 0
  if (v >= 255) return 255
  return Math.round(v)
}

export function clamp01(v: number): number {
  if (v <= 0) return 0
  if (v >= 1) return 1
  return v
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [128, 128, 128]
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [128, 128, 128]
  }
  return [r, g, b]
}

export function getPointParam(
  params: EffectParamMap,
  id: string,
  defX = 50,
  defY = 50,
): { x: number; y: number } {
  const v = params[id]
  if (v && typeof v === 'object' && 'x' in v && 'y' in v) {
    return {
      x: Number.isFinite(v.x) ? v.x : defX,
      y: Number.isFinite(v.y) ? v.y : defY,
    }
  }
  return { x: defX, y: defY }
}

export function rgbToHsv01(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h /= 6
    if (h < 0) h += 1
  }
  const s = max === 0 ? 0 : d / max
  return [h, s, max]
}

export function hsv01ToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 1) + 1) % 1
  const c = v * s
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1))
  const m = v - c
  let rn = 0
  let gn = 0
  let bn = 0
  const sector = Math.floor(hh * 6)
  if (sector === 0) [rn, gn, bn] = [c, x, 0]
  else if (sector === 1) [rn, gn, bn] = [x, c, 0]
  else if (sector === 2) [rn, gn, bn] = [0, c, x]
  else if (sector === 3) [rn, gn, bn] = [0, x, c]
  else if (sector === 4) [rn, gn, bn] = [x, 0, c]
  else [rn, gn, bn] = [c, 0, x]
  return [clampByte((rn + m) * 255), clampByte((gn + m) * 255), clampByte((bn + m) * 255)]
}

/** Deterministic fast hash noise in [0, 1]. */
export function seededHash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

/** Smooth premultiplied bilinear sample into out[outOffset..outOffset+3]. */
export function sampleBilinear(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  outOffset: number,
  dst: Uint8ClampedArray,
  edgeClamp = false,
): void {
  if (!edgeClamp && (sx < -0.5 || sy < -0.5 || sx > width - 0.5 || sy > height - 0.5)) {
    dst[outOffset] = 0
    dst[outOffset + 1] = 0
    dst[outOffset + 2] = 0
    dst[outOffset + 3] = 0
    return
  }

  const cx = Math.max(0, Math.min(width - 1, sx))
  const cy = Math.max(0, Math.min(height - 1, sy))
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const fx = cx - x0
  const fy = cy - y0

  const w00 = (1 - fx) * (1 - fy)
  const w10 = fx * (1 - fy)
  const w01 = (1 - fx) * fy
  const w11 = fx * fy

  const o00 = (y0 * width + x0) * 4
  const o10 = (y0 * width + x1) * 4
  const o01 = (y1 * width + x0) * 4
  const o11 = (y1 * width + x1) * 4

  const a00 = pixels[o00 + 3] / 255
  const a10 = pixels[o10 + 3] / 255
  const a01 = pixels[o01 + 3] / 255
  const a11 = pixels[o11 + 3] / 255

  const alpha = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11
  if (alpha < 0.002) {
    dst[outOffset] = 0
    dst[outOffset + 1] = 0
    dst[outOffset + 2] = 0
    dst[outOffset + 3] = 0
    return
  }

  const pr =
    pixels[o00] * a00 * w00 +
    pixels[o10] * a10 * w10 +
    pixels[o01] * a01 * w01 +
    pixels[o11] * a11 * w11
  const pg =
    pixels[o00 + 1] * a00 * w00 +
    pixels[o10 + 1] * a10 * w10 +
    pixels[o01 + 1] * a01 * w01 +
    pixels[o11 + 1] * a11 * w11
  const pb =
    pixels[o00 + 2] * a00 * w00 +
    pixels[o10 + 2] * a10 * w10 +
    pixels[o01 + 2] * a01 * w01 +
    pixels[o11 + 2] * a11 * w11

  dst[outOffset] = clampByte(pr / alpha)
  dst[outOffset + 1] = clampByte(pg / alpha)
  dst[outOffset + 2] = clampByte(pb / alpha)
  dst[outOffset + 3] = clampByte(alpha * 255)
}

export function buildGaussianKernel(radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius))
  const sigma = Math.max(0.5, r / 2.2)
  const size = r * 2 + 1
  const kernel = new Float32Array(size)
  const twoSigmaSq = 2 * sigma * sigma
  let sum = 0
  for (let i = -r; i <= r; i++) {
    const val = Math.exp(-(i * i) / twoSigmaSq)
    kernel[i + r] = val
    sum += val
  }
  for (let i = 0; i < size; i++) {
    kernel[i] /= sum
  }
  return kernel
}

export function separableGaussianBlur(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  if (radius < 1 || width <= 0 || height <= 0) {
    return new Uint8ClampedArray(pixels)
  }
  const r = Math.min(48, Math.max(1, Math.round(radius)))
  const kernel = buildGaussianKernel(r)
  const total = width * height
  const temp = new Float32Array(total * 4)
  const out = new Uint8ClampedArray(total * 4)

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      for (let k = -r; k <= r; k++) {
        const sx = Math.max(0, Math.min(width - 1, x + k))
        const off = (rowOff + sx) * 4
        const w = kernel[k + r]
        const a = pixels[off + 3] / 255
        sr += pixels[off] * a * w
        sg += pixels[off + 1] * a * w
        sb += pixels[off + 2] * a * w
        sa += pixels[off + 3] * w
      }
      const dst = (rowOff + x) * 4
      temp[dst] = sr
      temp[dst + 1] = sg
      temp[dst + 2] = sb
      temp[dst + 3] = sa
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      for (let k = -r; k <= r; k++) {
        const sy = Math.max(0, Math.min(height - 1, y + k))
        const off = (sy * width + x) * 4
        const w = kernel[k + r]
        sr += temp[off] * w
        sg += temp[off + 1] * w
        sb += temp[off + 2] * w
        sa += temp[off + 3] * w
      }
      const dst = (y * width + x) * 4
      const alpha = Math.max(0, Math.min(255, sa))
      if (alpha > 0.5) {
        const invA = 255 / alpha
        out[dst] = clampByte(sr * invA)
        out[dst + 1] = clampByte(sg * invA)
        out[dst + 2] = clampByte(sb * invA)
      }
      out[dst + 3] = clampByte(alpha)
    }
  }

  return out
}

/**
 * Fast 2-pass Chamfer (3-4) Euclidean distance transform from alpha >= threshold (or alpha < threshold when inward=true).
 * Returns pixel distances in units of 1.0 px (capped at maxRadius + 2).
 */
export function computeAlphaDistanceField(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 32,
  inward = false,
): Float32Array {
  const n = width * height
  const INF = 1e6
  const dist = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const isOpaque = pixels[i * 4 + 3] >= threshold
    const isSeed = inward ? !isOpaque : isOpaque
    dist[i] = isSeed ? 0 : INF
  }

  const d1 = 1
  const d2 = 1.41421356

  // Forward pass
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      const idx = row + x
      let best = dist[idx]
      if (best === 0) continue
      if (x > 0) best = Math.min(best, dist[idx - 1] + d1)
      if (y > 0) {
        best = Math.min(best, dist[idx - width] + d1)
        if (x > 0) best = Math.min(best, dist[idx - width - 1] + d2)
        if (x + 1 < width) best = Math.min(best, dist[idx - width + 1] + d2)
      }
      dist[idx] = best
    }
  }

  // Backward pass
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x
      let best = dist[idx]
      if (best === 0) continue
      if (x + 1 < width) best = Math.min(best, dist[idx + 1] + d1)
      if (y + 1 < height) {
        best = Math.min(best, dist[idx + width] + d1)
        if (x + 1 < width) best = Math.min(best, dist[idx + width + 1] + d2)
        if (x > 0) best = Math.min(best, dist[idx + width - 1] + d2)
      }
      dist[idx] = best
    }
  }

  return dist
}

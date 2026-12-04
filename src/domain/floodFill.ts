import type { SelectionCombineMode, SelectionMask } from './selection'

export type WandColorMode = 'perceptual' | 'hue' | 'oklab'

export type RegionMaskResult = {
  mask: Uint8Array
  x: number
  y: number
  width: number
  height: number
  count: number
}

export type RegionMaskOptions = {
  edgeAware?: boolean
  cleanSpeckles?: boolean
  colorMode?: WandColorMode
  denoise?: boolean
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

/** Perceptual redmean color distance normalized to `0..255`. */
export function perceptualColorDistance(
  r1: number,
  g1: number,
  b1: number,
  a1: number,
  r2: number,
  g2: number,
  b2: number,
  a2: number,
): number {
  const da = Math.abs(a1 - a2)
  if (a1 === 0 && a2 === 0) return 0
  if (a1 === 0 || a2 === 0) return Math.max(da, 255)

  const rMean = (r1 + r2) * 0.5
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  const colorDist =
    Math.sqrt(
      (2 + rMean / 256) * dr * dr +
        4 * dg * dg +
        (2 + (255 - rMean) / 256) * db * db,
    ) / 3
  const maxChannel = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db), da)
  return Math.max(colorDist, maxChannel * 0.85, da)
}

const SRGB_TO_LINEAR_LUT = (() => {
  const lut = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    const c = i / 255
    lut[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return lut
})()

function srgbByteToLinear(byte: number): number {
  const idx = byte < 0 ? 0 : byte > 255 ? 255 : Math.round(byte)
  return SRGB_TO_LINEAR_LUT[idx]
}

/** Converts sRGB bytes `[0..255]` into OKLab `[L, a, b]` coordinates. */
export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbByteToLinear(r)
  const lg = srgbByteToLinear(g)
  const lb = srgbByteToLinear(b)

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Perceptually uniform OKLab distance normalized to `0..255`. */
export function oklabColorDistance(
  r1: number,
  g1: number,
  b1: number,
  a1: number,
  r2: number,
  g2: number,
  b2: number,
  a2: number,
): number {
  const da = Math.abs(a1 - a2)
  if (a1 === 0 && a2 === 0) return 0
  if (a1 === 0 || a2 === 0) return Math.max(da, 255)

  const [L1, oa1, ob1] = rgbToOklab(r1, g1, b1)
  const [L2, oa2, ob2] = rgbToOklab(r2, g2, b2)
  const dL = L1 - L2
  const dA = oa1 - oa2
  const dB = ob1 - ob2
  const dist = Math.sqrt(dL * dL + 3.2 * (dA * dA + dB * dB)) * 255
  return Math.max(Math.min(255, dist), da)
}

/**
 * Lighting-tolerant Hue/Chroma distance in OKLab normalized to `0..255`.
 * Groups shaded/lit variations of the same hue while separating distinct hues.
 */
export function hueChromaColorDistance(
  r1: number,
  g1: number,
  b1: number,
  a1: number,
  r2: number,
  g2: number,
  b2: number,
  a2: number,
): number {
  const da = Math.abs(a1 - a2)
  if (a1 === 0 && a2 === 0) return 0
  if (a1 === 0 || a2 === 0) return Math.max(da, 255)

  const [L1, oa1, ob1] = rgbToOklab(r1, g1, b1)
  const [L2, oa2, ob2] = rgbToOklab(r2, g2, b2)
  const c1 = Math.hypot(oa1, ob1)
  const c2 = Math.hypot(oa2, ob2)
  const dL = L1 - L2
  const dA = oa1 - oa2
  const dB = ob1 - ob2

  let dist: number
  if (c1 > 0.025 && c2 > 0.025) {
    // Compare normalized chroma directions + mild lightness weight
    const na1 = oa1 / c1
    const nb1 = ob1 / c1
    const na2 = oa2 / c2
    const nb2 = ob2 / c2
    const dirDiff = Math.hypot(na1 - na2, nb1 - nb2)
    const chromaDiff = Math.abs(c1 - c2)
    dist = (dirDiff * 0.65 + chromaDiff * 1.15 + Math.abs(dL) * 0.28) * 255
  } else {
    dist = Math.hypot(dL * 0.9, dA * 2.2, dB * 2.2) * 255
  }
  return Math.max(Math.min(255, dist), da)
}

function computeSobelEdgeAt(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  idx: number,
): number {
  const x = idx % width
  const y = (idx - x) / width
  if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) return 0

  const tl = (idx - width - 1) * 4
  const tc = (idx - width) * 4
  const tr = (idx - width + 1) * 4
  const ml = (idx - 1) * 4
  const mr = (idx + 1) * 4
  const bl = (idx + width - 1) * 4
  const bc = (idx + width) * 4
  const br = (idx + width + 1) * 4

  const gxR = -pixels[tl] + pixels[tr] - 2 * pixels[ml] + 2 * pixels[mr] - pixels[bl] + pixels[br]
  const gyR = -pixels[tl] - 2 * pixels[tc] - pixels[tr] + pixels[bl] + 2 * pixels[bc] + pixels[br]
  const gxG =
    -pixels[tl + 1] +
    pixels[tr + 1] -
    2 * pixels[ml + 1] +
    2 * pixels[mr + 1] -
    pixels[bl + 1] +
    pixels[br + 1]
  const gyG =
    -pixels[tl + 1] -
    2 * pixels[tc + 1] -
    pixels[tr + 1] +
    pixels[bl + 1] +
    2 * pixels[bc + 1] +
    pixels[br + 1]
  const gxB =
    -pixels[tl + 2] +
    pixels[tr + 2] -
    2 * pixels[ml + 2] +
    2 * pixels[mr + 2] -
    pixels[bl + 2] +
    pixels[br + 2]
  const gyB =
    -pixels[tl + 2] -
    2 * pixels[tc + 2] -
    pixels[tr + 2] +
    pixels[bl + 2] +
    2 * pixels[bc + 2] +
    pixels[br + 2]

  const mag =
    Math.sqrt(
      0.30 * (gxR * gxR + gyR * gyR) +
        0.52 * (gxG * gxG + gyG * gyG) +
        0.24 * (gxB * gxB + gyB * gyB),
    ) * 0.25
  return mag > 255 ? 255 : mag
}

function getDistanceFn(mode: WandColorMode | undefined) {
  if (mode === 'hue') return hueChromaColorDistance
  if (mode === 'oklab') return oklabColorDistance
  return perceptualColorDistance
}

/** Fast 3x3 edge-preserving bilateral smooth for JPEG/grainy selection masks. */
export function denoiseRgbaBilateral3x3(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  sigmaColor = 32,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length)
  if (width <= 0 || height <= 0) return out
  const thresh = Math.max(4, sigmaColor)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cOff = (y * width + x) * 4
      const cr = pixels[cOff]
      const cg = pixels[cOff + 1]
      const cb = pixels[cOff + 2]
      const ca = pixels[cOff + 3]

      if (ca === 0) {
        out[cOff] = cr
        out[cOff + 1] = cg
        out[cOff + 2] = cb
        out[cOff + 3] = 0
        continue
      }

      let sr = cr * 2
      let sg = cg * 2
      let sb = cb * 2
      let wSum = 2

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const nOff = (ny * width + nx) * 4
          const na = pixels[nOff + 3]
          if (na < 16) continue
          const nr = pixels[nOff]
          const ng = pixels[nOff + 1]
          const nb = pixels[nOff + 2]
          const diff = Math.max(Math.abs(nr - cr), Math.abs(ng - cg), Math.abs(nb - cb))
          if (diff <= thresh) {
            sr += nr
            sg += ng
            sb += nb
            wSum += 1
          }
        }
      }

      out[cOff] = Math.round(sr / wSum)
      out[cOff + 1] = Math.round(sg / wSum)
      out[cOff + 2] = Math.round(sb / wSum)
      out[cOff + 3] = ca
    }
  }
  return out
}

/**
 * Removes bright/tinted background halos ("saçak") along foreground transparency boundaries
 * using interior foreground color decontamination and outer fringe alpha cleanup.
 */
export function defringeRgbaEdges(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  radius = 2,
  strength = 0.85,
): Uint8ClampedArray {
  const total = width * height
  const out = new Uint8ClampedArray(pixels)
  if (width <= 0 || height <= 0 || pixels.length < total * 4) return out

  const rBound = Math.max(1, Math.min(4, Math.round(radius)))
  const clampStrength = Math.min(1, Math.max(0, strength))
  const cleanMask = new Uint8Array(total)

  // Step 1: Identify clean opaque interior pixels not touching semi/transparent fringes.
  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x
      const a = pixels[idx * 4 + 3]
      if (a < 245) continue
      const leftA = x > 0 ? pixels[(idx - 1) * 4 + 3] : a
      const rightA = x + 1 < width ? pixels[(idx + 1) * 4 + 3] : a
      const upA = y > 0 ? pixels[(idx - width) * 4 + 3] : a
      const downA = y + 1 < height ? pixels[(idx + width) * 4 + 3] : a
      if (leftA >= 220 && rightA >= 220 && upA >= 220 && downA >= 220) {
        cleanMask[idx] = 1
      }
    }
  }

  // Step 2: Decontaminate semi-transparent and 1..radius boundary foreground pixels.
  const searchR = rBound + 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (cleanMask[idx]) continue
      const off = idx * 4
      const a = pixels[off + 3]
      if (a === 0) continue

      let nearTrans = a < 235
      if (!nearTrans) {
        for (let dy = -rBound; dy <= rBound && !nearTrans; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= height) continue
          for (let dx = -rBound; dx <= rBound; dx++) {
            const nx = x + dx
            if (nx < 0 || nx >= width) continue
            if (pixels[(ny * width + nx) * 4 + 3] < 200) {
              nearTrans = true
              break
            }
          }
        }
      }
      if (!nearTrans) continue

      let sumR = 0
      let sumG = 0
      let sumB = 0
      let sumW = 0

      // Prefer verified clean interior pixels first.
      for (let dy = -searchR; dy <= searchR; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -searchR; dx <= searchR; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const nIdx = ny * width + nx
          if (!cleanMask[nIdx]) continue
          const w = 1 / (dx * dx + dy * dy + 0.5)
          const nOff = nIdx * 4
          sumR += pixels[nOff] * w
          sumG += pixels[nOff + 1] * w
          sumB += pixels[nOff + 2] * w
          sumW += w
        }
      }

      // Fallback for ultra-thin strokes (<2px wide): borrow from more opaque neighbors.
      if (sumW === 0) {
        for (let dy = -searchR; dy <= searchR; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= height) continue
          for (let dx = -searchR; dx <= searchR; dx++) {
            const nx = x + dx
            if (nx < 0 || nx >= width) continue
            const nIdx = ny * width + nx
            const nOff = nIdx * 4
            const na = pixels[nOff + 3]
            if (na < Math.max(190, a + 25)) continue
            const w = (na / 255) / (dx * dx + dy * dy + 0.5)
            sumR += pixels[nOff] * w
            sumG += pixels[nOff + 1] * w
            sumB += pixels[nOff + 2] * w
            sumW += w
          }
        }
      }

      if (sumW === 0) continue
      const cleanR = sumR / sumW
      const cleanG = sumG / sumW
      const cleanB = sumB / sumW
      const curR = pixels[off]
      const curG = pixels[off + 1]
      const curB = pixels[off + 2]

      const colorDist = perceptualColorDistance(curR, curG, curB, 255, cleanR, cleanG, cleanB, 255)
      if (colorDist <= 14) continue

      const distFactor = Math.min(1, Math.max(0.45, (colorDist - 12) / 55))
      const alphaBoost = a < 180 ? 1 : 0.9
      const blend = Math.min(1, clampStrength * distFactor * alphaBoost)
      out[off] = Math.round(curR * (1 - blend) + cleanR * blend)
      out[off + 1] = Math.round(curG * (1 - blend) + cleanG * blend)
      out[off + 2] = Math.round(curB * (1 - blend) + cleanB * blend)

      if (a < 96 && colorDist > 38) {
        const nextA = Math.round(a * (1 - clampStrength * 0.7))
        if (nextA < 12) {
          out[off] = 0
          out[off + 1] = 0
          out[off + 2] = 0
          out[off + 3] = 0
        } else {
          out[off + 3] = nextA
        }
      }
    }
  }

  return out
}

function cropBinaryGridToMask(
  grid: Uint8Array,
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number,
): SelectionMask | null {
  let minX = gridW
  let minY = gridH
  let maxX = -1
  let maxY = -1

  for (let r = 0; r < gridH; r++) {
    const rowOff = r * gridW
    for (let c = 0; c < gridW; c++) {
      if (grid[rowOff + c] === 0) continue
      if (c < minX) minX = c
      if (c > maxX) maxX = c
      if (r < minY) minY = r
      if (r > maxY) maxY = r
    }
  }

  if (maxX < minX || maxY < minY) return null

  const outW = maxX - minX + 1
  const outH = maxY - minY + 1
  const data = new Uint8Array(outW * outH)
  for (let r = 0; r < outH; r++) {
    const srcStart = (minY + r) * gridW + minX
    data.set(grid.subarray(srcStart, srcStart + outW), r * outW)
  }

  return {
    x: gridX + minX,
    y: gridY + minY,
    width: outW,
    height: outH,
    data,
  }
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
  options?: RegionMaskOptions,
): RegionMaskResult | null {
  if (width <= 0 || height <= 0) return null
  const sx = Math.floor(seedX)
  const sy = Math.floor(seedY)
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return null

  const total = width * height
  const seedPixelIdx = sy * width + sx
  if (clipMask && clipMask[seedPixelIdx] === 0) return null

  const clampedTol = Math.min(100, Math.max(0, tolerance))
  const edgeAware = Boolean(options?.edgeAware)
  const cleanSpeckles = Boolean(options?.cleanSpeckles)
  const colorMode = options?.colorMode ?? 'perceptual'
  const distanceFn = getDistanceFn(colorMode)
  const samplePixels = options?.denoise
    ? denoiseRgbaBilateral3x3(pixels, width, height)
    : pixels
  const maxDelta = edgeAware
    ? (clampedTol / 100) * 200
    : Math.round((clampedTol / 100) * 255)

  const seedOffset = seedPixelIdx * 4
  let tr = samplePixels[seedOffset]
  let tg = samplePixels[seedOffset + 1]
  let tb = samplePixels[seedOffset + 2]
  let ta = samplePixels[seedOffset + 3]

  // In edge-aware mode, sample a clean 3x3 average near the seed to resist JPEG/photo grain.
  if (edgeAware && ta > 0) {
    let sr = 0
    let sg = 0
    let sb = 0
    let sa = 0
    let n = 0
    for (let dy = -1; dy <= 1; dy++) {
      const ny = sy + dy
      if (ny < 0 || ny >= height) continue
      for (let dx = -1; dx <= 1; dx++) {
        const nx = sx + dx
        if (nx < 0 || nx >= width) continue
        const off = (ny * width + nx) * 4
        if (samplePixels[off + 3] === 0) continue
        const d = distanceFn(
          tr,
          tg,
          tb,
          ta,
          samplePixels[off],
          samplePixels[off + 1],
          samplePixels[off + 2],
          samplePixels[off + 3],
        )
        if (d <= 20) {
          sr += samplePixels[off]
          sg += samplePixels[off + 1]
          sb += samplePixels[off + 2]
          sa += samplePixels[off + 3]
          n++
        }
      }
    }
    if (n > 0) {
      tr = Math.round(sr / n)
      tg = Math.round(sg / n)
      tb = Math.round(sb / n)
      ta = Math.round(sa / n)
    }
  }

  const [, sOa, sOb] = ta > 0 ? rgbToOklab(tr, tg, tb) : [0, 0, 0]
  const seedChroma = Math.hypot(sOa, sOb)
  const useNeutralGuard = edgeAware && colorMode !== 'hue' && ta > 0 && seedChroma < 0.028

  const seedDistance = (pixelIdx: number): number => {
    const off = pixelIdx * 4
    const r = samplePixels[off]
    const g = samplePixels[off + 1]
    const b = samplePixels[off + 2]
    const a = samplePixels[off + 3]
    const base = distanceFn(tr, tg, tb, ta, r, g, b, a)
    if (!useNeutralGuard || a === 0) return base
    const [, oa, ob] = rgbToOklab(r, g, b)
    const candChroma = Math.hypot(oa, ob)
    if (candChroma <= 0.042) return base
    return Math.min(255, base + (candChroma - 0.028) * 1.9 * 255)
  }

  const maxExtendedDelta = maxDelta * 1.5
  const stepFloor = Math.max(4.5, maxDelta * 0.18)
  const stepHardStop = Math.max(12, maxDelta * 0.48)
  const gradFloor = Math.max(7, maxDelta * 0.30)
  const gradHardStop = Math.max(18, maxDelta * 0.72)
  const maxGeodesicCost = Math.max(12, maxDelta * 1.45)

  const matchesSeedOnly = (pixelIdx: number): boolean => {
    if (clipMask && clipMask[pixelIdx] === 0) return false
    const off = pixelIdx * 4
    const a = samplePixels[off + 3]
    if (ta === 0) return a <= maxDelta
    return seedDistance(pixelIdx) <= maxDelta
  }

  const selected = new Uint8Array(total)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let count = 0

  const markPixel = (idx: number, x: number, y: number) => {
    selected[idx] = 255
    count++
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }

  if (contiguous && edgeAware) {
    if (ta === 0) {
      // Fast alpha-only flood when clicking transparent regions.
      if (matchesSeedOnly(seedPixelIdx)) {
        const queue = new Int32Array(total)
        let head = 0
        let tail = 0
        markPixel(seedPixelIdx, sx, sy)
        queue[tail++] = seedPixelIdx
        while (head < tail) {
          const curr = queue[head++]
          const x = curr % width
          const y = (curr - x) / width
          const tryPush = (nb: number, nx: number, ny: number) => {
            if (!selected[nb] && matchesSeedOnly(nb)) {
              markPixel(nb, nx, ny)
              queue[tail++] = nb
            }
          }
          if (x > 0) tryPush(curr - 1, x - 1, y)
          if (x < width - 1) tryPush(curr + 1, x + 1, y)
          if (y > 0) tryPush(curr - width, x, y - 1)
          if (y < height - 1) tryPush(curr + width, x, y + 1)
        }
      }
    } else if (matchesSeedOnly(seedPixelIdx)) {
      // Geodesic Sobel Dial's bucket queue: glides smoothly over gradients, halts on structural edges.
      const maxBucket = Math.max(1, Math.ceil(maxGeodesicCost))
      const buckets: number[][] = Array.from({ length: maxBucket + 1 }, () => [])
      const bestCost = new Float32Array(total)
      bestCost.fill(1e9)
      bestCost[seedPixelIdx] = 0
      buckets[0].push(seedPixelIdx)

      const tryNeighbor = (curr: number, currCost: number, nb: number) => {
        if (selected[nb]) return
        if (clipMask && clipMask[nb] === 0) return
        const nbOff = nb * 4
        const nbA = samplePixels[nbOff + 3]
        if (nbA === 0) return

        const dSeed = seedDistance(nb)
        if (dSeed > maxExtendedDelta) return

        const curOff = curr * 4
        const stepDist = distanceFn(
          samplePixels[curOff],
          samplePixels[curOff + 1],
          samplePixels[curOff + 2],
          samplePixels[curOff + 3],
          samplePixels[nbOff],
          samplePixels[nbOff + 1],
          samplePixels[nbOff + 2],
          nbA,
        )
        if (stepDist > stepHardStop) return

        const gradNb = stepDist > stepFloor * 0.55
          ? computeSobelEdgeAt(samplePixels, width, height, nb)
          : 0
        if (gradNb > gradHardStop && stepDist > stepFloor && dSeed > maxDelta * 0.4) {
          return
        }

        const gradPen =
          gradNb > gradFloor && stepDist > stepFloor * 0.55 ? (gradNb - gradFloor) * 1.1 : 0
        const stepPen = stepDist > stepFloor ? (stepDist - stepFloor) * 0.85 : 0
        const seedPen = dSeed > maxDelta * 0.88 ? (dSeed - maxDelta * 0.88) * 0.5 : 0
        const nextCost = currCost + gradPen + stepPen + seedPen

        if (nextCost <= maxGeodesicCost && nextCost < bestCost[nb]) {
          bestCost[nb] = nextCost
          const bIdx = Math.min(maxBucket, Math.floor(nextCost))
          buckets[bIdx].push(nb)
        }
      }

      for (let b = 0; b <= maxBucket; b++) {
        const list = buckets[b]
        while (list.length > 0) {
          const curr = list.pop()!
          if (selected[curr]) continue
          const x = curr % width
          const y = (curr - x) / width
          markPixel(curr, x, y)
          const currCost = bestCost[curr]

          if (x > 0) tryNeighbor(curr, currCost, curr - 1)
          if (x < width - 1) tryNeighbor(curr, currCost, curr + 1)
          if (y > 0) tryNeighbor(curr, currCost, curr - width)
          if (y < height - 1) tryNeighbor(curr, currCost, curr + width)
        }
      }
    }
  } else if (contiguous) {
    let stack = new Int32Array(Math.min(total, 65536))
    let sp = 0
    if (matchesSeedOnly(seedPixelIdx)) {
      stack[sp++] = seedPixelIdx
    }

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

      while (x > 0 && !selected[rowStart + x - 1] && matchesSeedOnly(rowStart + x - 1)) {
        x--
      }

      let spanAbove = false
      let spanBelow = false

      while (x < width) {
        const idx = rowStart + x
        if (selected[idx] || !matchesSeedOnly(idx)) break

        markPixel(idx, x, y)

        if (y > 0) {
          const up = idx - width
          const upMatch = !selected[up] && matchesSeedOnly(up)
          if (!spanAbove && upMatch) {
            pushSeed(up)
            spanAbove = true
          } else if (spanAbove && !upMatch) {
            spanAbove = false
          }
        }

        if (y < height - 1) {
          const down = idx + width
          const downMatch = !selected[down] && matchesSeedOnly(down)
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
        if (!matchesSeedOnly(idx)) continue
        markPixel(idx, x, y)
      }
    }
  }

  if (count === 0 || maxX < minX || maxY < minY) return null

  // Single interior hole-fill pass: closes tiny 1px noise speckles surrounded by >= 6 neighbors.
  if (cleanSpeckles && maxX - minX >= 2 && maxY - minY >= 2) {
    const toFill: number[] = []
    for (let y = minY + 1; y < maxY; y++) {
      const rowOff = y * width
      for (let x = minX + 1; x < maxX; x++) {
        const idx = rowOff + x
        if (selected[idx] !== 0) continue
        if (clipMask && clipMask[idx] === 0) continue
        let neighbors = 0
        if (selected[idx - 1]) neighbors++
        if (selected[idx + 1]) neighbors++
        if (selected[idx - width]) neighbors++
        if (selected[idx + width]) neighbors++
        if (selected[idx - width - 1]) neighbors++
        if (selected[idx - width + 1]) neighbors++
        if (selected[idx + width - 1]) neighbors++
        if (selected[idx + width + 1]) neighbors++
        if (neighbors >= 6) {
          toFill.push(idx)
        }
      }
    }
    for (const idx of toFill) {
      selected[idx] = 255
      count++
    }
  }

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

/** Combines two cropped selection masks using Replace, Add (union), or Subtract. */
export function combineSelectionMasks(
  base: SelectionMask | null,
  incoming: SelectionMask,
  mode: SelectionCombineMode,
): SelectionMask | null {
  if (mode === 'replace' || !base) {
    return mode === 'subtract' ? null : incoming
  }

  if (mode === 'add') {
    const minX = Math.min(base.x, incoming.x)
    const minY = Math.min(base.y, incoming.y)
    const maxX = Math.max(base.x + base.width, incoming.x + incoming.width)
    const maxY = Math.max(base.y + base.height, incoming.y + incoming.height)
    const outW = maxX - minX
    const outH = maxY - minY
    const data = new Uint8Array(outW * outH)

    for (let r = 0; r < base.height; r++) {
      const dstOff = (base.y - minY + r) * outW + (base.x - minX)
      const srcOff = r * base.width
      for (let c = 0; c < base.width; c++) {
        if (base.data[srcOff + c] > 0) data[dstOff + c] = 255
      }
    }

    for (let r = 0; r < incoming.height; r++) {
      const dstOff = (incoming.y - minY + r) * outW + (incoming.x - minX)
      const srcOff = r * incoming.width
      for (let c = 0; c < incoming.width; c++) {
        if (incoming.data[srcOff + c] > 0) data[dstOff + c] = 255
      }
    }

    return cropBinaryGridToMask(data, minX, minY, outW, outH)
  }

  // mode === 'subtract'
  const data = new Uint8Array(base.data)
  const overlapLeft = Math.max(base.x, incoming.x)
  const overlapTop = Math.max(base.y, incoming.y)
  const overlapRight = Math.min(base.x + base.width, incoming.x + incoming.width)
  const overlapBottom = Math.min(base.y + base.height, incoming.y + incoming.height)

  for (let y = overlapTop; y < overlapBottom; y++) {
    const baseRow = (y - base.y) * base.width
    const inRow = (y - incoming.y) * incoming.width
    for (let x = overlapLeft; x < overlapRight; x++) {
      if (incoming.data[inRow + (x - incoming.x)] > 0) {
        data[baseRow + (x - base.x)] = 0
      }
    }
  }

  return cropBinaryGridToMask(data, base.x, base.y, base.width, base.height)
}

/** Inverts a selection mask across the full document canvas dimensions. */
export function invertSelectionMask(
  mask: SelectionMask,
  docWidth: number,
  docHeight: number,
): SelectionMask | null {
  if (docWidth <= 0 || docHeight <= 0) return null
  const full = new Uint8Array(docWidth * docHeight)
  full.fill(255)

  const startX = Math.max(0, mask.x)
  const startY = Math.max(0, mask.y)
  const endX = Math.min(docWidth, mask.x + mask.width)
  const endY = Math.min(docHeight, mask.y + mask.height)

  for (let y = startY; y < endY; y++) {
    const mRow = (y - mask.y) * mask.width
    const fRow = y * docWidth
    for (let x = startX; x < endX; x++) {
      if (mask.data[mRow + (x - mask.x)] > 0) {
        full[fRow + x] = 0
      }
    }
  }

  return cropBinaryGridToMask(full, 0, 0, docWidth, docHeight)
}

/** Expands (`+1 px` dilation) or contracts (`-1 px` erosion) a selection mask cleanly. */
export function morphSelectionMask(
  mask: SelectionMask,
  docWidth: number,
  docHeight: number,
  op: 'expand' | 'contract',
): SelectionMask | null {
  const { x: mx, y: my, width: mw, height: mh, data } = mask
  if (mw <= 0 || mh <= 0 || docWidth <= 0 || docHeight <= 0) return null

  if (op === 'expand') {
    const outLeft = Math.max(0, mx - 1)
    const outTop = Math.max(0, my - 1)
    const outRight = Math.min(docWidth, mx + mw + 1)
    const outBottom = Math.min(docHeight, my + mh + 1)
    const outW = outRight - outLeft
    const outH = outBottom - outTop
    if (outW <= 0 || outH <= 0) return null

    const out = new Uint8Array(outW * outH)
    for (let r = 0; r < mh; r++) {
      const gy = my + r
      if (gy < 0 || gy >= docHeight) continue
      const rowOff = r * mw
      for (let c = 0; c < mw; c++) {
        if (data[rowOff + c] === 0) continue
        const gx = mx + c
        if (gx < 0 || gx >= docWidth) continue

        const oc = gx - outLeft
        const orow = gy - outTop
        out[orow * outW + oc] = 255
        if (oc > 0) out[orow * outW + oc - 1] = 255
        if (oc + 1 < outW) out[orow * outW + oc + 1] = 255
        if (orow > 0) out[(orow - 1) * outW + oc] = 255
        if (orow + 1 < outH) out[(orow + 1) * outW + oc] = 255
      }
    }
    return cropBinaryGridToMask(out, outLeft, outTop, outW, outH)
  }

  // op === 'contract' (4-connected erosion: edge/boundary pixels are removed)
  const out = new Uint8Array(mw * mh)
  for (let r = 1; r < mh - 1; r++) {
    const rowOff = r * mw
    for (let c = 1; c < mw - 1; c++) {
      const idx = rowOff + c
      if (
        data[idx] > 0 &&
        data[idx - 1] > 0 &&
        data[idx + 1] > 0 &&
        data[idx - mw] > 0 &&
        data[idx + mw] > 0
      ) {
        out[idx] = 255
      }
    }
  }
  return cropBinaryGridToMask(out, mx, my, mw, mh)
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

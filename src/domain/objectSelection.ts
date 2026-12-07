import { removeBackgroundBorderSeeds } from './backgroundRemoval'
import { buildMaskOutlinePath, rgbToOklab } from './floodFill'
import type { SelectionBounds, SelectionMask } from './selection'

export type SmartSelectOptions = {
  /** Sensitivity 0..100 (default 50). Higher = more inclusive of varied object tones/edges. */
  sensitivity?: number
  /** Refine edge snap radius in full-res pixels (default 2). */
  refineRadius?: number
}

export type DetectedObject = {
  id: string
  index: number
  bounds: SelectionBounds
  centroid: { x: number; y: number }
  area: number
  confidence: number
  mask: SelectionMask
  outlinePath: string
}

type LabCenter = { L: number; A: number; B: number }

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function downsampleCrop(
  pixels: Uint8ClampedArray,
  imgW: number,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
  maxSide = 224,
): { pixels: Uint8ClampedArray; w: number; h: number } {
  const scale = Math.min(1, maxSide / Math.max(1, Math.max(cropW, cropH)))
  const sw = Math.max(8, Math.round(cropW * scale))
  const sh = Math.max(8, Math.round(cropH * scale))
  const out = new Uint8ClampedArray(sw * sh * 4)

  for (let y = 0; y < sh; y++) {
    const sy0 = cropY + Math.floor((y * cropH) / sh)
    const sy1 = Math.max(sy0 + 1, cropY + Math.floor(((y + 1) * cropH) / sh))
    for (let x = 0; x < sw; x++) {
      const sx0 = cropX + Math.floor((x * cropW) / sw)
      const sx1 = Math.max(sx0 + 1, cropX + Math.floor(((x + 1) * cropW) / sw))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let cnt = 0
      for (let py = sy0; py < sy1; py++) {
        for (let px = sx0; px < sx1; px++) {
          const o = (py * imgW + px) * 4
          r += pixels[o]
          g += pixels[o + 1]
          b += pixels[o + 2]
          a += pixels[o + 3]
          cnt++
        }
      }
      const d = (y * sw + x) * 4
      out[d] = Math.round(r / cnt)
      out[d + 1] = Math.round(g / cnt)
      out[d + 2] = Math.round(b / cnt)
      out[d + 3] = Math.round(a / cnt)
    }
  }
  return { pixels: out, w: sw, h: sh }
}

function buildLabAndSobel(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): { L: Float32Array; A: Float32Array; B: Float32Array; grad: Float32Array } {
  const n = w * h
  const L = new Float32Array(n)
  const A = new Float32Array(n)
  const B = new Float32Array(n)

  for (let i = 0; i < n; i++) {
    const o = i * 4
    if (pixels[o + 3] < 12) continue
    const [l, a, b] = rgbToOklab(pixels[o], pixels[o + 1], pixels[o + 2])
    L[i] = l
    A[i] = a
    B[i] = b
  }

  const grad = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) {
    const row = y * w
    for (let x = 1; x < w - 1; x++) {
      const i = row + x
      const tl = i - w - 1
      const tc = i - w
      const tr = i - w + 1
      const ml = i - 1
      const mr = i + 1
      const bl = i + w - 1
      const bc = i + w
      const br = i + w + 1

      const gxL = -L[tl] + L[tr] - 2 * L[ml] + 2 * L[mr] - L[bl] + L[br]
      const gyL = -L[tl] - 2 * L[tc] - L[tr] + L[bl] + 2 * L[bc] + L[br]
      const gxA = -A[tl] + A[tr] - 2 * A[ml] + 2 * A[mr] - A[bl] + A[br]
      const gyA = -A[tl] - 2 * A[tc] - A[tr] + A[bl] + 2 * A[bc] + A[br]
      const gxB = -B[tl] + B[tr] - 2 * B[ml] + 2 * B[mr] - B[bl] + B[br]
      const gyB = -B[tl] - 2 * B[tc] - B[tr] + B[bl] + 2 * B[bc] + B[br]

      const mag =
        Math.sqrt(
          gxL * gxL +
            gyL * gyL +
            3.2 * (gxA * gxA + gyA * gyA + gxB * gxB + gyB * gyB),
        ) *
        0.25 *
        255
      grad[i] = mag > 255 ? 255 : mag
    }
  }
  return { L, A, B, grad }
}

function fitKMeans(
  indices: number[],
  L: Float32Array,
  A: Float32Array,
  B: Float32Array,
  k: number,
  iters = 6,
): LabCenter[] {
  if (indices.length === 0) return []
  const maxSamples = 900
  const step = Math.max(1, Math.floor(indices.length / maxSamples))
  const samples: number[] = []
  for (let i = 0; i < indices.length; i += step) {
    samples.push(indices[i])
  }
  const actualK = Math.min(k, samples.length)
  const centers: LabCenter[] = []

  // Deterministic farthest-point seeding for crisp color separation
  const first = samples[Math.floor(samples.length / 2)]
  centers.push({ L: L[first], A: A[first], B: B[first] })

  while (centers.length < actualK) {
    let bestIdx = samples[0]
    let bestDist = -1
    for (let s = 0; s < samples.length; s++) {
      const idx = samples[s]
      let minD = Infinity
      for (let c = 0; c < centers.length; c++) {
        const dL = L[idx] - centers[c].L
        const dA = A[idx] - centers[c].A
        const dB = B[idx] - centers[c].B
        const d = dL * dL + 3.0 * (dA * dA + dB * dB)
        if (d < minD) minD = d
      }
      if (minD > bestDist) {
        bestDist = minD
        bestIdx = idx
      }
    }
    centers.push({ L: L[bestIdx], A: A[bestIdx], B: B[bestIdx] })
  }

  const sumL = new Float64Array(actualK)
  const sumA = new Float64Array(actualK)
  const sumB = new Float64Array(actualK)
  const counts = new Int32Array(actualK)

  for (let it = 0; it < iters; it++) {
    sumL.fill(0)
    sumA.fill(0)
    sumB.fill(0)
    counts.fill(0)

    for (let s = 0; s < samples.length; s++) {
      const idx = samples[s]
      const l = L[idx]
      const a = A[idx]
      const b = B[idx]
      let bestC = 0
      let bestD = Infinity
      for (let c = 0; c < actualK; c++) {
        const dL = l - centers[c].L
        const dA = a - centers[c].A
        const dB = b - centers[c].B
        const d = dL * dL + 3.0 * (dA * dA + dB * dB)
        if (d < bestD) {
          bestD = d
          bestC = c
        }
      }
      sumL[bestC] += l
      sumA[bestC] += a
      sumB[bestC] += b
      counts[bestC]++
    }

    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        centers[c].L = sumL[c] / counts[c]
        centers[c].A = sumA[c] / counts[c]
        centers[c].B = sumB[c] / counts[c]
      }
    }
  }
  return centers
}

function minLabDist(l: number, a: number, b: number, centers: LabCenter[]): number {
  let minD = Infinity
  for (let c = 0; c < centers.length; c++) {
    const dL = l - centers[c].L
    const dA = a - centers[c].A
    const dB = b - centers[c].B
    const d = dL * dL + 3.0 * (dA * dA + dB * dB)
    if (d < minD) minD = d
  }
  return Math.sqrt(minD)
}

function fillInteriorHoles(mask: Uint8Array, w: number, h: number): void {
  const n = w * h
  const visited = new Uint8Array(n)
  const queue = new Int32Array(n)
  let head = 0
  let tail = 0

  const tryPush = (idx: number) => {
    if (visited[idx] || mask[idx] !== 0) return
    visited[idx] = 1
    queue[tail++] = idx
  }

  for (let x = 0; x < w; x++) {
    tryPush(x)
    tryPush((h - 1) * w + x)
  }
  for (let y = 1; y < h - 1; y++) {
    tryPush(y * w)
    tryPush(y * w + (w - 1))
  }

  while (head < tail) {
    const idx = queue[head++]
    const x = idx % w
    const y = (idx - x) / w
    if (x > 0) tryPush(idx - 1)
    if (x + 1 < w) tryPush(idx + 1)
    if (y > 0) tryPush(idx - w)
    if (y + 1 < h) tryPush(idx + w)
  }

  // Any unvisited 0-pixel is completely enclosed -> fill it as foreground
  for (let i = 0; i < n; i++) {
    if (mask[i] === 0 && visited[i] === 0) {
      mask[i] = 255
    }
  }
}

function cropBinaryMask(
  full: Uint8Array,
  fullW: number,
  fullH: number,
  offsetX = 0,
  offsetY = 0,
): SelectionMask | null {
  let minX = fullW
  let minY = fullH
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < fullH; y++) {
    const row = y * fullW
    for (let x = 0; x < fullW; x++) {
      if (full[row + x] === 0) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }

  if (maxX < minX || maxY < minY) return null
  const cw = maxX - minX + 1
  const ch = maxY - minY + 1
  const data = new Uint8Array(cw * ch)

  for (let y = 0; y < ch; y++) {
    const srcOff = (minY + y) * fullW + minX
    const dstOff = y * cw
    for (let x = 0; x < cw; x++) {
      data[dstOff + x] = full[srcOff + x] ? 255 : 0
    }
  }

  return {
    x: offsetX + minX,
    y: offsetY + minY,
    width: cw,
    height: ch,
    data,
  }
}

/** Upsamples a downscaled binary mask to crop full-res and snaps edges to OKLab FG/BG models. */
function upsampleAndSnapMask(
  smallMask: Uint8Array,
  sw: number,
  sh: number,
  pixels: Uint8ClampedArray,
  imgW: number,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
  fgCenters: LabCenter[],
  bgCenters: LabCenter[],
  snapRadius = 2,
): Uint8Array {
  const full = new Uint8Array(cropW * cropH)
  const scaleX = sw / cropW
  const scaleY = sh / cropH

  for (let y = 0; y < cropH; y++) {
    const fy = (y + 0.5) * scaleY - 0.5
    const y0 = clamp(Math.floor(fy), 0, sh - 1)
    const y1 = clamp(y0 + 1, 0, sh - 1)
    const wy = clamp(fy - y0, 0, 1)
    const row = y * cropW

    for (let x = 0; x < cropW; x++) {
      const fx = (x + 0.5) * scaleX - 0.5
      const x0 = clamp(Math.floor(fx), 0, sw - 1)
      const x1 = clamp(x0 + 1, 0, sw - 1)
      const wx = clamp(fx - x0, 0, 1)

      const v00 = smallMask[y0 * sw + x0] ? 1 : 0
      const v10 = smallMask[y0 * sw + x1] ? 1 : 0
      const v01 = smallMask[y1 * sw + x0] ? 1 : 0
      const v11 = smallMask[y1 * sw + x1] ? 1 : 0

      const prob =
        v00 * (1 - wx) * (1 - wy) +
        v10 * wx * (1 - wy) +
        v01 * (1 - wx) * wy +
        v11 * wx * wy

      const imgOff = ((cropY + y) * imgW + (cropX + x)) * 4
      if (pixels[imgOff + 3] < 16) {
        full[row + x] = 0
        continue
      }

      full[row + x] = prob >= 0.5 ? 255 : 0
    }
  }

  if (snapRadius <= 0 || fgCenters.length === 0 || bgCenters.length === 0) {
    return full
  }

  // Color-guided boundary snapping within ±snapRadius pixels of the mask edge
  const snapped = new Uint8Array(full)
  const r = Math.min(4, Math.max(1, Math.round(snapRadius)))

  for (let y = r; y < cropH - r; y++) {
    const row = y * cropW
    for (let x = r; x < cropW - r; x++) {
      const idx = row + x
      const cur = full[idx]
      // Check if near boundary
      let isBorder = false
      for (let dy = -r; dy <= r && !isBorder; dy += r) {
        for (let dx = -r; dx <= r; dx += r) {
          if (full[(y + dy) * cropW + (x + dx)] !== cur) {
            isBorder = true
            break
          }
        }
      }
      if (!isBorder) continue

      const o = ((cropY + y) * imgW + (cropX + x)) * 4
      if (pixels[o + 3] < 16) {
        snapped[idx] = 0
        continue
      }
      const [l, a, b] = rgbToOklab(pixels[o], pixels[o + 1], pixels[o + 2])
      const dFg = minLabDist(l, a, b, fgCenters)
      const dBg = minLabDist(l, a, b, bgCenters)
      snapped[idx] = dFg <= dBg * 1.03 ? 255 : 0
    }
  }

  return snapped
}

function runEdgeAwareGrabCut(
  prob: Float32Array,
  fixedBg: Uint8Array,
  fixedFg: Uint8Array,
  alpha: Uint8Array,
  L: Float32Array,
  A: Float32Array,
  B: Float32Array,
  grad: Float32Array,
  w: number,
  h: number,
  sensitivity: number,
  iterations = 4,
): { fgCenters: LabCenter[]; bgCenters: LabCenter[] } {
  const n = w * h
  const sensBias = (clamp(sensitivity, 0, 100) - 50) * 0.0045
  let fgCenters: LabCenter[] = []
  let bgCenters: LabCenter[] = []
  const next = new Float32Array(n)

  for (let iter = 0; iter < iterations; iter++) {
    const fgIndices: number[] = []
    const bgIndices: number[] = []
    for (let i = 0; i < n; i++) {
      if (alpha[i] < 16) continue
      if (fixedBg[i] || prob[i] < 0.32) bgIndices.push(i)
      else if (fixedFg[i] || prob[i] > 0.65) fgIndices.push(i)
    }

    if (fgIndices.length < 4 || bgIndices.length < 4) break
    fgCenters = fitKMeans(fgIndices, L, A, B, 5, 5)
    bgCenters = fitKMeans(bgIndices, L, A, B, 5, 5)

    // Unary likelihood update
    for (let i = 0; i < n; i++) {
      if (alpha[i] < 16 || fixedBg[i]) {
        prob[i] = 0
        continue
      }
      if (fixedFg[i]) {
        prob[i] = 1
        continue
      }
      const dFg = minLabDist(L[i], A[i], B[i], fgCenters)
      const dBg = minLabDist(L[i], A[i], B[i], bgCenters)
      const denom = dFg + dBg + 1e-5
      const unary = clamp(dBg / denom + sensBias, 0, 1)
      prob[i] = prob[i] * 0.35 + unary * 0.65
    }

    // 2 passes of edge-stopping bilateral smoothness
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w
        for (let x = 1; x < w - 1; x++) {
          const i = row + x
          if (alpha[i] < 16 || fixedBg[i]) {
            next[i] = 0
            continue
          }
          if (fixedFg[i]) {
            next[i] = 1
            continue
          }
          const l0 = L[i]
          const a0 = A[i]
          const b0 = B[i]
          const g0 = grad[i]
          let wSum = 1.4
          let pSum = prob[i] * 1.4

          const nbs = [i - 1, i + 1, i - w, i + w]
          for (let k = 0; k < 4; k++) {
            const j = nbs[k]
            const dL = l0 - L[j]
            const dA = a0 - A[j]
            const dB = b0 - B[j]
            const cDistSq = dL * dL + 3.0 * (dA * dA + dB * dB)
            const edgePen = (g0 + grad[j]) * 0.006
            const weight = Math.exp(-cDistSq * 95 - edgePen)
            wSum += weight
            pSum += prob[j] * weight
          }
          next[i] = pSum / wSum
        }
      }
      for (let i = 0; i < n; i++) {
        if (!fixedBg[i] && !fixedFg[i] && alpha[i] >= 16) {
          prob[i] = next[i]
        }
      }
    }
  }

  return { fgCenters, bgCenters }
}

/**
 * Selects a distinct object inside a user-dragged bounding box using
 * GrabCut-style OKLab K-Means modeling + edge-stopping smoothness + boundary snapping.
 */
export function selectObjectInBox(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  box: SelectionBounds,
  options?: SmartSelectOptions,
): SelectionMask | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null

  const bx0 = clamp(Math.floor(box.x), 0, width - 1)
  const by0 = clamp(Math.floor(box.y), 0, height - 1)
  const bx1 = clamp(Math.ceil(box.x + box.width), bx0 + 1, width)
  const by1 = clamp(Math.ceil(box.y + box.height), by0 + 1, height)
  const bw = bx1 - bx0
  const bh = by1 - by0
  if (bw < 4 || bh < 4) return null

  const sensitivity = options?.sensitivity ?? 50
  const refineRadius = options?.refineRadius ?? 2

  // Fast path: if the box border is predominantly transparent, select opaque pixels inside box cleanly.
  let opaqueInBox = 0
  let transparentOnBoxBorder = 0
  let borderSamples = 0
  for (let x = bx0; x < bx1; x += Math.max(1, Math.floor(bw / 64))) {
    borderSamples += 2
    if (pixels[(by0 * width + x) * 4 + 3] < 16) transparentOnBoxBorder++
    if (pixels[((by1 - 1) * width + x) * 4 + 3] < 16) transparentOnBoxBorder++
  }
  for (let y = by0; y < by1; y += Math.max(1, Math.floor(bh / 64))) {
    borderSamples += 2
    if (pixels[(y * width + bx0) * 4 + 3] < 16) transparentOnBoxBorder++
    if (pixels[(y * width + (bx1 - 1)) * 4 + 3] < 16) transparentOnBoxBorder++
  }

  if (borderSamples > 0 && transparentOnBoxBorder / borderSamples >= 0.72) {
    const boxMask = new Uint8Array(bw * bh)
    for (let y = 0; y < bh; y++) {
      const row = y * bw
      for (let x = 0; x < bw; x++) {
        if (pixels[((by0 + y) * width + (bx0 + x)) * 4 + 3] >= 16) {
          boxMask[row + x] = 255
          opaqueInBox++
        }
      }
    }
    if (opaqueInBox > 0) {
      return cropBinaryMask(boxMask, bw, bh, bx0, by0)
    }
  }

  // Expand context ring around the box so outside pixels serve as Sure Background
  const padX = Math.max(12, Math.round(bw * 0.25))
  const padY = Math.max(12, Math.round(bh * 0.25))
  const cropX = Math.max(0, bx0 - padX)
  const cropY = Math.max(0, by0 - padY)
  const cropX1 = Math.min(width, bx1 + padX)
  const cropY1 = Math.min(height, by1 + padY)
  const cropW = cropX1 - cropX
  const cropH = cropY1 - cropY

  const ds = downsampleCrop(pixels, width, cropX, cropY, cropW, cropH, 224)
  const { w: sw, h: sh } = ds
  const n = sw * sh
  const { L, A, B, grad } = buildLabAndSobel(ds.pixels, sw, sh)
  const alpha = new Uint8Array(n)
  for (let i = 0; i < n; i++) alpha[i] = ds.pixels[i * 4 + 3]

  // Map user box into downscaled coordinates
  const sbx0 = clamp(Math.floor(((bx0 - cropX) * sw) / cropW), 0, sw - 1)
  const sby0 = clamp(Math.floor(((by0 - cropY) * sh) / cropH), 0, sh - 1)
  const sbx1 = clamp(Math.ceil(((bx1 - cropX) * sw) / cropW), sbx0 + 1, sw)
  const sby1 = clamp(Math.ceil(((by1 - cropY) * sh) / cropH), sby0 + 1, sh)

  const fixedBg = new Uint8Array(n)
  const fixedFg = new Uint8Array(n)
  const prob = new Float32Array(n)

  const cx = (sbx0 + sbx1) * 0.5
  const cy = (sby0 + sby1) * 0.5
  const rx = Math.max(1, (sbx1 - sbx0) * 0.5)
  const ry = Math.max(1, (sby1 - sby0) * 0.5)

  for (let y = 0; y < sh; y++) {
    const row = y * sw
    const inY = y >= sby0 && y < sby1
    for (let x = 0; x < sw; x++) {
      const idx = row + x
      if (alpha[idx] < 16) {
        fixedBg[idx] = 1
        prob[idx] = 0
        continue
      }
      const inBox = inY && x >= sbx0 && x < sbx1
      if (!inBox) {
        fixedBg[idx] = 1
        prob[idx] = 0
      } else {
        // Gentle elliptical center prior inside the box
        const nx = (x - cx) / rx
        const ny = (y - cy) / ry
        const r2 = nx * nx + ny * ny
        prob[idx] = r2 < 0.64 ? 0.78 : 0.52
      }
    }
  }

  // If the box touched the canvas border and had very few outside pixels, use box perimeter as BG seed
  let bgSeedCount = 0
  for (let i = 0; i < n; i++) if (fixedBg[i] && alpha[i] >= 16) bgSeedCount++
  if (bgSeedCount < 16) {
    for (let x = sbx0; x < sbx1; x++) {
      prob[sby0 * sw + x] = 0.1
      prob[(sby1 - 1) * sw + x] = 0.1
    }
    for (let y = sby0; y < sby1; y++) {
      prob[y * sw + sbx0] = 0.1
      prob[y * sw + (sbx1 - 1)] = 0.1
    }
  }

  const { fgCenters, bgCenters } = runEdgeAwareGrabCut(
    prob,
    fixedBg,
    fixedFg,
    alpha,
    L,
    A,
    B,
    grad,
    sw,
    sh,
    sensitivity,
    4,
  )

  const smallMask = new Uint8Array(n)
  let fgCount = 0
  for (let i = 0; i < n; i++) {
    if (!fixedBg[i] && prob[i] >= 0.5) {
      smallMask[i] = 255
      fgCount++
    }
  }

  // Fallback if GrabCut eliminated everything (e.g., uniform region inside box)
  if (fgCount < 4) {
    for (let y = sby0; y < sby1; y++) {
      for (let x = sbx0; x < sbx1; x++) {
        const idx = y * sw + x
        if (alpha[idx] >= 16) smallMask[idx] = 255
      }
    }
  }

  fillInteriorHoles(smallMask, sw, sh)

  const fullMask = upsampleAndSnapMask(
    smallMask,
    sw,
    sh,
    pixels,
    width,
    cropX,
    cropY,
    cropW,
    cropH,
    fgCenters,
    bgCenters,
    refineRadius,
  )

  // Strictly clip to the user's drawn box so we never leak outside
  for (let y = 0; y < cropH; y++) {
    const gy = cropY + y
    const row = y * cropW
    const inY = gy >= by0 && gy < by1
    for (let x = 0; x < cropW; x++) {
      const gx = cropX + x
      if (!inY || gx < bx0 || gx >= bx1) {
        fullMask[row + x] = 0
      }
    }
  }

  return cropBinaryMask(fullMask, cropW, cropH, cropX, cropY)
}

/**
 * Smart Click-to-Select Object:
 * - On transparent-bounded layers: selects the entire clicked opaque object island (all colors/shading).
 * - On opaque backgrounds: runs Edge-Bounded Geodesic MBD from the clicked seed + local GrabCut refinement.
 */
export function selectObjectAtPoint(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  options?: SmartSelectOptions,
): SelectionMask | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null
  const sx = clamp(Math.floor(seedX), 0, width - 1)
  const sy = clamp(Math.floor(seedY), 0, height - 1)

  const seedAlpha = pixels[(sy * width + sx) * 4 + 3]
  if (seedAlpha < 16) return null

  // 1) Transparent-island check: BFS over alpha >= 16 from (sx, sy)
  const totalPx = width * height
  const visited = new Uint8Array(totalPx)
  const queue = new Int32Array(totalPx)
  let head = 0
  let tail = 0
  const startIdx = sy * width + sx
  visited[startIdx] = 1
  queue[tail++] = startIdx

  let touchesAllFourEdges = 0
  let hitTop = false
  let hitBottom = false
  let hitLeft = false
  let hitRight = false
  const abortLimit = Math.floor(totalPx * 0.88)

  while (head < tail && tail <= abortLimit) {
    const idx = queue[head++]
    const x = idx % width
    const y = (idx - x) / width
    if (y === 0) hitTop = true
    if (y === height - 1) hitBottom = true
    if (x === 0) hitLeft = true
    if (x === width - 1) hitRight = true

    if (x > 0) {
      const nIdx = idx - 1
      if (!visited[nIdx] && pixels[nIdx * 4 + 3] >= 16) {
        visited[nIdx] = 1
        queue[tail++] = nIdx
      }
    }
    if (x + 1 < width) {
      const nIdx = idx + 1
      if (!visited[nIdx] && pixels[nIdx * 4 + 3] >= 16) {
        visited[nIdx] = 1
        queue[tail++] = nIdx
      }
    }
    if (y > 0) {
      const nIdx = idx - width
      if (!visited[nIdx] && pixels[nIdx * 4 + 3] >= 16) {
        visited[nIdx] = 1
        queue[tail++] = nIdx
      }
    }
    if (y + 1 < height) {
      const nIdx = idx + width
      if (!visited[nIdx] && pixels[nIdx * 4 + 3] >= 16) {
        visited[nIdx] = 1
        queue[tail++] = nIdx
      }
    }
  }

  touchesAllFourEdges = (hitTop ? 1 : 0) + (hitBottom ? 1 : 0) + (hitLeft ? 1 : 0) + (hitRight ? 1 : 0)
  // If this opaque island is bounded by transparency (doesn't flood the whole opaque frame)
  if (tail <= abortLimit && touchesAllFourEdges < 4) {
    const island = new Uint8Array(totalPx)
    for (let i = 0; i < tail; i++) island[queue[i]] = 255
    return cropBinaryMask(island, width, height, 0, 0)
  }

  // 2) Opaque background: First check if clicked point sits on a salient foreground object
  const sensitivity = options?.sensitivity ?? 50
  const refineRadius = options?.refineRadius ?? 2
  const ds = downsampleCrop(pixels, width, 0, 0, width, height, 224)
  const { w: sw, h: sh } = ds
  const n = sw * sh
  const { L, A, B, grad } = buildLabAndSobel(ds.pixels, sw, sh)
  const alpha = new Uint8Array(n)
  for (let i = 0; i < n; i++) alpha[i] = ds.pixels[i * 4 + 3]

  const dsx = clamp(Math.floor((sx * sw) / width), 0, sw - 1)
  const dsy = clamp(Math.floor((sy * sh) / height), 0, sh - 1)
  const seedIdx = dsy * sw + dsx

  const salTol = Math.round(clamp(16 + (100 - sensitivity) * 0.32, 10, 55))
  const { pixels: salFg } = removeBackgroundBorderSeeds(ds.pixels, sw, sh, {
    tolerance: salTol,
    defringeRadius: 0,
    denoise: true,
  })

  // If the clicked point is inside a salient object, extract its connected component and snap edges!
  if (salFg[seedIdx * 4 + 3] >= 32) {
    const compMask = new Uint8Array(n)
    const visSal = new Uint8Array(n)
    const qSal = new Int32Array(n)
    let hSal = 0
    let tSal = 0
    visSal[seedIdx] = 1
    compMask[seedIdx] = 255
    qSal[tSal++] = seedIdx

    const fgIdxList: number[] = []
    const bgIdxList: number[] = []

    while (hSal < tSal) {
      const idx = qSal[hSal++]
      fgIdxList.push(idx)
      const x = idx % sw
      const y = (idx - x) / sw
      const pushSal = (ni: number) => {
        if (visSal[ni]) return
        visSal[ni] = 1
        if (salFg[ni * 4 + 3] >= 32) {
          compMask[ni] = 255
          qSal[tSal++] = ni
        } else if (alpha[ni] >= 16) {
          bgIdxList.push(ni)
        }
      }
      if (x > 0) pushSal(idx - 1)
      if (x + 1 < sw) pushSal(idx + 1)
      if (y > 0) pushSal(idx - sw)
      if (y + 1 < sh) pushSal(idx + sw)
    }

    if (tSal >= 8 && tSal < n * 0.92) {
      fillInteriorHoles(compMask, sw, sh)
      // Sample surrounding background ring if border sample was small
      if (bgIdxList.length < 16) {
        for (let i = 0; i < n; i += 4) {
          if (!compMask[i] && alpha[i] >= 16) bgIdxList.push(i)
        }
      }
      const fgCenters = fitKMeans(fgIdxList, L, A, B, 5, 5)
      const bgCenters = fitKMeans(bgIdxList, L, A, B, 5, 5)
      const fullMask = upsampleAndSnapMask(
        compMask,
        sw,
        sh,
        pixels,
        width,
        0,
        0,
        width,
        height,
        fgCenters,
        bgCenters,
        refineRadius,
      )
      return cropBinaryMask(fullMask, width, height, 0, 0)
    }
  }

  // 3) Fallback (clicked on background or non-salient sub-region):
  // Edge-barrier geodesic distance (max-barrier, not cumulative shading sum) + local GrabCut
  const barrier = new Float32Array(n)
  barrier.fill(1e9)
  barrier[seedIdx] = 0
  const seedL = L[seedIdx]
  const seedA = A[seedIdx]
  const seedB = B[seedIdx]
  const edgeScale = 0.008 * (1.3 - (sensitivity / 100) * 0.65)

  const relax = (curr: number, nb: number) => {
    const dL = L[curr] - seedL
    const dA = A[curr] - seedA
    const dB = B[curr] - seedB
    const fromSeed = Math.sqrt(dL * dL + 3.0 * (dA * dA + dB * dB))
    const stepEdge = Math.max(grad[curr], grad[nb]) * edgeScale
    const cand = Math.max(barrier[nb], fromSeed * 0.8 + stepEdge)
    if (cand < barrier[curr]) barrier[curr] = cand
  }

  for (let pass = 0; pass < 4; pass++) {
    if (pass % 2 === 0) {
      for (let y = 0; y < sh; y++) {
        const row = y * sw
        for (let x = 0; x < sw; x++) {
          const i = row + x
          if (x > 0) relax(i, i - 1)
          if (y > 0) relax(i, i - sw)
        }
      }
    } else {
      for (let y = sh - 1; y >= 0; y--) {
        const row = y * sw
        for (let x = sw - 1; x >= 0; x--) {
          const i = row + x
          if (x + 1 < sw) relax(i, i + 1)
          if (y + 1 < sh) relax(i, i + sw)
        }
      }
    }
  }

  const cutoff = 0.18 + (sensitivity / 100) * 0.36
  const prob = new Float32Array(n)
  const fixedBg = new Uint8Array(n)
  const fixedFg = new Uint8Array(n)

  for (let i = 0; i < n; i++) {
    if (alpha[i] < 16) {
      fixedBg[i] = 1
      prob[i] = 0
      continue
    }
    const d = barrier[i]
    if (d <= cutoff * 0.55) {
      prob[i] = 0.9
    } else if (d <= cutoff) {
      prob[i] = 0.65
    } else if (d >= cutoff * 1.7) {
      fixedBg[i] = 1
      prob[i] = 0
    } else {
      prob[i] = 0.2
    }
  }
  fixedFg[seedIdx] = 1
  prob[seedIdx] = 1

  const { fgCenters, bgCenters } = runEdgeAwareGrabCut(
    prob,
    fixedBg,
    fixedFg,
    alpha,
    L,
    A,
    B,
    grad,
    sw,
    sh,
    sensitivity,
    3,
  )

  // Keep only the connected component containing the clicked seed
  const smallMask = new Uint8Array(n)
  const vis2 = new Uint8Array(n)
  const q2 = new Int32Array(n)
  let h2 = 0
  let t2 = 0
  vis2[seedIdx] = 1
  q2[t2++] = seedIdx
  smallMask[seedIdx] = 255

  while (h2 < t2) {
    const idx = q2[h2++]
    const x = idx % sw
    const y = (idx - x) / sw
    const tryAdd = (ni: number) => {
      if (vis2[ni] || prob[ni] < 0.5 || alpha[ni] < 16) return
      vis2[ni] = 1
      smallMask[ni] = 255
      q2[t2++] = ni
    }
    if (x > 0) tryAdd(idx - 1)
    if (x + 1 < sw) tryAdd(idx + 1)
    if (y > 0) tryAdd(idx - sw)
    if (y + 1 < sh) tryAdd(idx + sw)
  }

  fillInteriorHoles(smallMask, sw, sh)

  const fullMask = upsampleAndSnapMask(
    smallMask,
    sw,
    sh,
    pixels,
    width,
    0,
    0,
    width,
    height,
    fgCenters,
    bgCenters,
    refineRadius,
  )

  return cropBinaryMask(fullMask, width, height, 0, 0)
}

/**
 * One-click Auto Subject Recognition ("Özneyi Seç"):
 * Detects the primary subject in the canvas/layer and returns a clean SelectionMask.
 */
export function selectMainSubject(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options?: SmartSelectOptions,
): SelectionMask | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null
  const total = width * height

  // Transparent-background fast path
  let borderTotal = 0
  let borderTrans = 0
  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 128))) {
    borderTotal += 2
    if (pixels[x * 4 + 3] < 16) borderTrans++
    if (pixels[((height - 1) * width + x) * 4 + 3] < 16) borderTrans++
  }
  for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 128))) {
    borderTotal += 2
    if (pixels[y * width * 4 + 3] < 16) borderTrans++
    if (pixels[(y * width + width - 1) * 4 + 3] < 16) borderTrans++
  }

  if (borderTotal > 0 && borderTrans / borderTotal >= 0.4) {
    const mask = new Uint8Array(total)
    let count = 0
    for (let i = 0; i < total; i++) {
      if (pixels[i * 4 + 3] >= 16) {
        mask[i] = 255
        count++
      }
    }
    if (count === 0) return null
    return cropBinaryMask(mask, width, height, 0, 0)
  }

  // Opaque-background saliency + Adaptive Edge-Aware MBD + GrabCut OKLab
  const sensitivity = options?.sensitivity ?? 50
  const tolerance = Math.round(clamp(16 + (100 - sensitivity) * 0.32, 10, 55))
  const { pixels: fgPixels } = removeBackgroundBorderSeeds(pixels, width, height, {
    tolerance,
    defringeRadius: 0,
    denoise: true,
  })

  const fullMask = new Uint8Array(total)
  let fgCount = 0
  for (let i = 0; i < total; i++) {
    if (fgPixels[i * 4 + 3] >= 32) {
      fullMask[i] = 255
      fgCount++
    }
  }
  if (fgCount === 0) return null

  fillInteriorHoles(fullMask, width, height)
  return cropBinaryMask(fullMask, width, height, 0, 0)
}

/**
 * Automatically scans the scene and detects all distinct objects ("Objeleri Tara"),
 * returning per-object bounds, masks, outline paths, centroids, and confidence scores.
 */
export function detectSceneObjects(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { maxObjects?: number; minAreaRatio?: number; sensitivity?: number },
): DetectedObject[] {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return []
  const maxObjects = options?.maxObjects ?? 10
  const minAreaRatio = options?.minAreaRatio ?? 0.0025

  // Downscale for fast multi-object connected-component analysis
  const ds = downsampleCrop(pixels, width, 0, 0, width, height, 256)
  const { w: sw, h: sh } = ds
  const n = sw * sh

  // Check if transparent-bounded
  let borderTotal = 0
  let borderTrans = 0
  for (let x = 0; x < sw; x++) {
    borderTotal += 2
    if (ds.pixels[x * 4 + 3] < 16) borderTrans++
    if (ds.pixels[((sh - 1) * sw + x) * 4 + 3] < 16) borderTrans++
  }

  const fgSmall = new Uint8Array(n)
  if (borderTotal > 0 && borderTrans / borderTotal >= 0.35) {
    for (let i = 0; i < n; i++) {
      if (ds.pixels[i * 4 + 3] >= 16) fgSmall[i] = 255
    }
  } else {
    const sensitivity = options?.sensitivity ?? 50
    const tolerance = Math.round(clamp(16 + (100 - sensitivity) * 0.32, 10, 55))
    const { pixels: cleaned } = removeBackgroundBorderSeeds(ds.pixels, sw, sh, {
      tolerance,
      defringeRadius: 0,
      denoise: true,
    })
    for (let i = 0; i < n; i++) {
      if (cleaned[i * 4 + 3] >= 32) fgSmall[i] = 255
    }
  }

  // Light 1px morphological opening to split hair-thin bridges between separate objects
  const eroded = new Uint8Array(n)
  for (let y = 1; y < sh - 1; y++) {
    const row = y * sw
    for (let x = 1; x < sw - 1; x++) {
      const i = row + x
      if (
        fgSmall[i] &&
        fgSmall[i - 1] &&
        fgSmall[i + 1] &&
        fgSmall[i - sw] &&
        fgSmall[i + sw]
      ) {
        eroded[i] = 255
      }
    }
  }

  // Connected-component labeling on eroded foreground
  const labels = new Int32Array(n)
  const queue = new Int32Array(n)
  let nextLabel = 1
  const compAreas: number[] = [0]

  for (let i = 0; i < n; i++) {
    if (!eroded[i] || labels[i] !== 0) continue
    const label = nextLabel++
    let head = 0
    let tail = 0
    labels[i] = label
    queue[tail++] = i
    while (head < tail) {
      const idx = queue[head++]
      const x = idx % sw
      const y = (idx - x) / sw
      const push = (ni: number) => {
        if (eroded[ni] && labels[ni] === 0) {
          labels[ni] = label
          queue[tail++] = ni
        }
      }
      if (x > 0) push(idx - 1)
      if (x + 1 < sw) push(idx + 1)
      if (y > 0) push(idx - sw)
      if (y + 1 < sh) push(idx + sw)
    }
    compAreas.push(tail)
  }

  // Re-attach boundary pixels of fgSmall to nearest component label (1-ring dilation)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < sh - 1; y++) {
      const row = y * sw
      for (let x = 1; x < sw - 1; x++) {
        const i = row + x
        if (!fgSmall[i] || labels[i] !== 0) continue
        const nb = labels[i - 1] || labels[i + 1] || labels[i - sw] || labels[i + sw]
        if (nb) {
          labels[i] = nb
          compAreas[nb]++
        }
      }
    }
  }

  const minSmallArea = Math.max(12, Math.floor(n * minAreaRatio))
  const validLabels: number[] = []
  for (let lbl = 1; lbl < nextLabel; lbl++) {
    if (compAreas[lbl] >= minSmallArea) validLabels.push(lbl)
  }
  validLabels.sort((a, b) => compAreas[b] - compAreas[a])
  const selectedLabels = validLabels.slice(0, maxObjects)

  const objects: DetectedObject[] = []
  for (let k = 0; k < selectedLabels.length; k++) {
    const lbl = selectedLabels[k]
    const compSmall = new Uint8Array(n)
    let sumX = 0
    let sumY = 0
    let cnt = 0
    for (let i = 0; i < n; i++) {
      if (labels[i] === lbl) {
        compSmall[i] = 255
        const x = i % sw
        const y = (i - x) / sw
        sumX += x
        sumY += y
        cnt++
      }
    }
    fillInteriorHoles(compSmall, sw, sh)

    // Upsample to full-res
    const full = upsampleAndSnapMask(
      compSmall,
      sw,
      sh,
      pixels,
      width,
      0,
      0,
      width,
      height,
      [],
      [],
      0,
    )
    const cropped = cropBinaryMask(full, width, height, 0, 0)
    if (!cropped || cropped.width < 4 || cropped.height < 4) continue

    let fullArea = 0
    for (let i = 0; i < cropped.data.length; i++) {
      if (cropped.data[i] !== 0) fullArea++
    }
    if (fullArea < 16) continue

    const outlinePath = buildMaskOutlinePath(cropped)
    const confidence = clamp(0.65 + Math.min(0.34, (cnt / n) * 2.5), 0.65, 0.99)

    objects.push({
      id: `obj-${k + 1}`,
      index: k + 1,
      bounds: {
        x: cropped.x,
        y: cropped.y,
        width: cropped.width,
        height: cropped.height,
      },
      centroid: {
        x: Math.round(((sumX / Math.max(1, cnt)) * width) / sw),
        y: Math.round(((sumY / Math.max(1, cnt)) * height) / sh),
      },
      area: fullArea,
      confidence,
      mask: cropped,
      outlinePath,
    })
  }

  return objects
}

/**
 * Smart Refine Edge ("Kenarı İyileştir"):
 * Re-aligns an existing selection mask to true image edges using OKLab FG/BG K-Means
 * in a ±radius transition band, fills small interior holes, and removes isolated speckles.
 */
export function refineSelectionMask(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  mask: SelectionMask,
  radius = 3,
): SelectionMask | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null
  const r = clamp(Math.round(radius), 1, 6)
  const pad = r + 4

  const rx0 = Math.max(0, mask.x - pad)
  const ry0 = Math.max(0, mask.y - pad)
  const rx1 = Math.min(width, mask.x + mask.width + pad)
  const ry1 = Math.min(height, mask.y + mask.height + pad)
  const rw = rx1 - rx0
  const rh = ry1 - ry0
  if (rw < 3 || rh < 3) return mask

  const localMask = new Uint8Array(rw * rh)
  for (let y = 0; y < mask.height; y++) {
    const gy = mask.y + y
    if (gy < ry0 || gy >= ry1) continue
    const ly = gy - ry0
    for (let x = 0; x < mask.width; x++) {
      const gx = mask.x + x
      if (gx < rx0 || gx >= rx1) continue
      localMask[ly * rw + (gx - rx0)] = mask.data[y * mask.width + x] ? 255 : 0
    }
  }

  const n = rw * rh
  const L = new Float32Array(n)
  const A = new Float32Array(n)
  const B = new Float32Array(n)
  const fgSamples: number[] = []
  const bgSamples: number[] = []

  for (let y = 0; y < rh; y++) {
    const row = y * rw
    for (let x = 0; x < rw; x++) {
      const i = row + x
      const o = ((ry0 + y) * width + (rx0 + x)) * 4
      if (pixels[o + 3] < 16) continue
      const [l, a, b] = rgbToOklab(pixels[o], pixels[o + 1], pixels[o + 2])
      L[i] = l
      A[i] = a
      B[i] = b

      // Check if strictly interior or exterior (distance >= r from border)
      if (y >= r && y < rh - r && x >= r && x < rw - r) {
        const cur = localMask[i]
        const sameRing =
          localMask[i - r] === cur &&
          localMask[i + r] === cur &&
          localMask[i - r * rw] === cur &&
          localMask[i + r * rw] === cur
        if (sameRing) {
          if (cur) fgSamples.push(i)
          else bgSamples.push(i)
        }
      }
    }
  }

  if (fgSamples.length < 4 || bgSamples.length < 4) {
    fillInteriorHoles(localMask, rw, rh)
    return cropBinaryMask(localMask, rw, rh, rx0, ry0)
  }

  const fgCenters = fitKMeans(fgSamples, L, A, B, 4, 5)
  const bgCenters = fitKMeans(bgSamples, L, A, B, 4, 5)
  const refined = new Uint8Array(localMask)

  for (let y = r; y < rh - r; y++) {
    const row = y * rw
    for (let x = r; x < rw - r; x++) {
      const i = row + x
      const cur = localMask[i]
      // Only re-evaluate pixels within ±r of the current selection border
      let nearEdge = false
      for (let dy = -r; dy <= r && !nearEdge; dy += r) {
        for (let dx = -r; dx <= r; dx += r) {
          if (localMask[(y + dy) * rw + (x + dx)] !== cur) {
            nearEdge = true
            break
          }
        }
      }
      if (!nearEdge) continue

      const o = ((ry0 + y) * width + (rx0 + x)) * 4
      if (pixels[o + 3] < 16) {
        refined[i] = 0
        continue
      }
      const dFg = minLabDist(L[i], A[i], B[i], fgCenters)
      const dBg = minLabDist(L[i], A[i], B[i], bgCenters)
      refined[i] = dFg <= dBg * 1.02 ? 255 : 0
    }
  }

  // 3x3 majority cleanup to remove isolated 1px speckles
  const smooth = new Uint8Array(refined)
  for (let y = 1; y < rh - 1; y++) {
    const row = y * rw
    for (let x = 1; x < rw - 1; x++) {
      const i = row + x
      let sum = 0
      for (let dy = -1; dy <= 1; dy++) {
        const rOff = (y + dy) * rw + x
        if (refined[rOff - 1]) sum++
        if (refined[rOff]) sum++
        if (refined[rOff + 1]) sum++
      }
      if (sum >= 6) smooth[i] = 255
      else if (sum <= 2) smooth[i] = 0
    }
  }

  fillInteriorHoles(smooth, rw, rh)
  return cropBinaryMask(smooth, rw, rh, rx0, ry0)
}

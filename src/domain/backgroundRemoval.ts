import {
  defringeRgbaEdges,
  denoiseRgbaBilateral3x3,
  rgbToOklab,
} from './floodFill'
import { findOpaqueBounds } from './upscale'

export type BackgroundRemovalOptions = {
  tolerance?: number
  defringeRadius?: number
  denoise?: boolean
}

export type BackgroundRemovalResult = {
  pixels: Uint8ClampedArray
  removedCount: number
}

function downsampleRgba(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  maxSide = 256,
): { pixels: Uint8ClampedArray; w: number; h: number } {
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const sw = Math.max(8, Math.round(w * scale))
  const sh = Math.max(8, Math.round(h * scale))
  if (sw === w && sh === h) return { pixels, w, h }

  const out = new Uint8ClampedArray(sw * sh * 4)
  for (let y = 0; y < sh; y++) {
    const sy0 = Math.floor((y * h) / sh)
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * h) / sh))
    for (let x = 0; x < sw; x++) {
      const sx0 = Math.floor((x * w) / sw)
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * w) / sw))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let cnt = 0
      for (let py = sy0; py < sy1; py++) {
        for (let px = sx0; px < sx1; px++) {
          const o = (py * w + px) * 4
          r += pixels[o]
          g += pixels[o + 1]
          b += pixels[o + 2]
          a += pixels[o + 3]
          cnt++
        }
      }
      const dOff = (y * sw + x) * 4
      out[dOff] = Math.round(r / cnt)
      out[dOff + 1] = Math.round(g / cnt)
      out[dOff + 2] = Math.round(b / cnt)
      out[dOff + 3] = Math.round(a / cnt)
    }
  }
  return { pixels: out, w: sw, h: sh }
}

function buildLabAndGrad(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): {
  L: Float32Array
  A: Float32Array
  B: Float32Array
  grad: Float32Array
} {
  const n = w * h
  const L = new Float32Array(n)
  const A = new Float32Array(n)
  const B = new Float32Array(n)

  for (let i = 0; i < n; i++) {
    const off = i * 4
    if (pixels[off + 3] === 0) continue
    const [l, a, b] = rgbToOklab(pixels[off], pixels[off + 1], pixels[off + 2])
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

type LabCenter = [number, number, number]

function fitKMeansLab(
  L: Float32Array,
  A: Float32Array,
  B: Float32Array,
  weights: Float32Array,
  n: number,
  k: number,
): LabCenter[] {
  const centers: LabCenter[] = []
  let bestIdx = 0
  let bestW = -1
  for (let i = 0; i < n; i++) {
    if (weights[i] > bestW) {
      bestW = weights[i]
      bestIdx = i
    }
  }
  if (bestW <= 0) return centers
  centers.push([L[bestIdx], A[bestIdx], B[bestIdx]])

  for (let c = 1; c < k; c++) {
    let farIdx = -1
    let farScore = -1
    for (let i = 0; i < n; i += 3) {
      const w = weights[i]
      if (w < 0.15) continue
      let minD = Infinity
      for (const ctr of centers) {
        const d =
          (L[i] - ctr[0]) ** 2 +
          3.2 * ((A[i] - ctr[1]) ** 2 + (B[i] - ctr[2]) ** 2)
        if (d < minD) minD = d
      }
      const score = minD * w
      if (score > farScore) {
        farScore = score
        farIdx = i
      }
    }
    if (farIdx < 0 || farScore < 1e-4) break
    centers.push([L[farIdx], A[farIdx], B[farIdx]])
  }

  const m = centers.length
  const sL = new Float64Array(m)
  const sA = new Float64Array(m)
  const sB = new Float64Array(m)
  const sW = new Float64Array(m)

  for (let iter = 0; iter < 5; iter++) {
    sL.fill(0)
    sA.fill(0)
    sB.fill(0)
    sW.fill(0)
    for (let i = 0; i < n; i++) {
      const w = weights[i]
      if (w < 0.05) continue
      let bestC = 0
      let bestD = Infinity
      for (let c = 0; c < m; c++) {
        const ctr = centers[c]
        const d =
          (L[i] - ctr[0]) ** 2 +
          3.2 * ((A[i] - ctr[1]) ** 2 + (B[i] - ctr[2]) ** 2)
        if (d < bestD) {
          bestD = d
          bestC = c
        }
      }
      sL[bestC] += L[i] * w
      sA[bestC] += A[i] * w
      sB[bestC] += B[i] * w
      sW[bestC] += w
    }
    for (let c = 0; c < m; c++) {
      if (sW[c] > 1e-4) {
        centers[c] = [sL[c] / sW[c], sA[c] / sW[c], sB[c] / sW[c]]
      }
    }
  }

  return centers
}

function minLabCenterDist(l: number, a: number, b: number, centers: LabCenter[]): number {
  let best = Infinity
  for (const c of centers) {
    const d = Math.sqrt(
      (l - c[0]) ** 2 + 3.2 * ((a - c[1]) ** 2 + (b - c[2]) ** 2),
    )
    if (d < best) best = d
  }
  return best
}

function computeAdaptiveEdgeMBD(
  pixels: Uint8ClampedArray,
  L: Float32Array,
  A: Float32Array,
  B: Float32Array,
  grad: Float32Array,
  w: number,
  h: number,
): { D: Float32Array; isBgSeed: Uint8Array } {
  const n = w * h
  const D = new Float32Array(n)
  const minL = new Float32Array(n)
  const maxL = new Float32Array(n)
  const minA = new Float32Array(n)
  const maxA = new Float32Array(n)
  const minB = new Float32Array(n)
  const maxB = new Float32Array(n)
  const edgeAcc = new Float32Array(n)
  const isBgSeed = new Uint8Array(n)
  D.fill(1e6)

  const initSeed = (i: number) => {
    isBgSeed[i] = 1
    D[i] = 0
    edgeAcc[i] = 0
    minL[i] = maxL[i] = L[i]
    minA[i] = maxA[i] = A[i]
    minB[i] = maxB[i] = B[i]
  }

  for (let i = 0; i < n; i++) {
    if (pixels[i * 4 + 3] < 16) initSeed(i)
  }

  for (let x = 0; x < w; x++) initSeed(x)
  const upperEnd = Math.floor(h * 0.58)
  for (let y = 0; y < upperEnd; y++) {
    initSeed(y * w)
    initSeed(y * w + w - 1)
  }

  // Detect whether a continuous lower body/hoodie spans bottom-center so portraits aren't clipped.
  let bcL = 0
  let bcA = 0
  let bcB = 0
  let bcN = 0
  for (let y = Math.floor(h * 0.85); y < h - 1; y++) {
    for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) {
      const idx = y * w + x
      if (pixels[idx * 4 + 3] < 16) continue
      bcL += L[idx]
      bcA += A[idx]
      bcB += B[idx]
      bcN++
    }
  }
  if (bcN > 0) {
    bcL /= bcN
    bcA /= bcN
    bcB /= bcN
  }

  let bcVar = 0
  for (let y = Math.floor(h * 0.85); y < h - 1; y++) {
    for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) {
      const idx = y * w + x
      if (pixels[idx * 4 + 3] < 16) continue
      bcVar +=
        (L[idx] - bcL) ** 2 +
        3.2 * ((A[idx] - bcA) ** 2 + (B[idx] - bcB) ** 2)
    }
  }
  bcVar = bcN > 0 ? Math.sqrt(bcVar / bcN) : 1

  const labDistToBc = (idx: number) =>
    Math.sqrt(
      (L[idx] - bcL) ** 2 + 3.2 * ((A[idx] - bcA) ** 2 + (B[idx] - bcB) ** 2),
    )

  const lowerEnd = Math.floor(h * 0.94)
  for (let y = upperEnd; y < lowerEnd; y++) {
    const leftIdx = y * w
    const rightIdx = y * w + w - 1
    const leftTorso = bcVar < 0.14 && labDistToBc(leftIdx) < 0.14
    const rightTorso = bcVar < 0.14 && labDistToBc(rightIdx) < 0.14
    if (!leftTorso) initSeed(leftIdx)
    if (!rightTorso) initSeed(rightIdx)
  }

  // If no uniform subject spans the bottom (e.g. centered cutout/scene), seed bottom edge where not centered subject.
  if (bcVar >= 0.14) {
    const botRow = (h - 1) * w
    for (let x = 0; x < w; x++) {
      const nx = x / w
      if (nx < 0.22 || nx > 0.78) {
        initSeed(botRow + x)
      }
    }
  }

  const relax = (i: number, nb: number) => {
    if (D[nb] >= 1e5) return
    const nMinL = Math.min(minL[nb], L[i])
    const nMaxL = Math.max(maxL[nb], L[i])
    const nMinA = Math.min(minA[nb], A[i])
    const nMaxA = Math.max(maxA[nb], A[i])
    const nMinB = Math.min(minB[nb], B[i])
    const nMaxB = Math.max(maxB[nb], B[i])
    const gJump = grad[i] > 20 ? (grad[i] - 20) / 255 : 0
    const nEdge = edgeAcc[nb] + gJump * 0.25
    const d =
      1.2 * (nMaxL - nMinL) +
      2.0 * (nMaxA - nMinA + (nMaxB - nMinB)) +
      Math.min(0.45, nEdge)
    if (d < D[i]) {
      D[i] = d
      edgeAcc[i] = nEdge
      minL[i] = nMinL
      maxL[i] = nMaxL
      minA[i] = nMinA
      maxA[i] = nMaxA
      minB[i] = nMinB
      maxB[i] = nMaxB
    }
  }

  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        const i = row + x
        if (x > 0) relax(i, i - 1)
        if (y > 0) relax(i, i - w)
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      const row = y * w
      for (let x = w - 1; x >= 0; x--) {
        const i = row + x
        if (x + 1 < w) relax(i, i + 1)
        if (y + 1 < h) relax(i, i + w)
      }
    }
  }

  return { D, isBgSeed }
}

/**
 * Pure TypeScript offline foreground/background extractor combining:
 * 1. Opaque-border check (safe no-op if layer already has transparent background).
 * 2. Downscaled Adaptive Edge-Aware Minimum Barrier Distance (MBD).
 * 3. Iterative GrabCut-style OKLab K-Means modeling + edge-stopping bilateral propagation.
 * 4. Primary component + small-hole cleanup, full-res color-guided boundary snapping & defringe.
 */
/** Runs adaptive MBD + OKLab GrabCut + guided snapping on an exact-bounds RGBA buffer. */
function runBackgroundRemovalCore(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  isSubRect: boolean,
  options?: BackgroundRemovalOptions,
): BackgroundRemovalResult | null {
  const total = width * height
  const { pixels: sm, w, h } = downsampleRgba(pixels, width, height, 256)
  const useDenoise = options?.denoise !== false
  const smSample = useDenoise ? denoiseRgbaBilateral3x3(sm, w, h, 24) : sm
  const { L, A, B, grad } = buildLabAndGrad(smSample, w, h)
  const n = w * h

  const { D: mbd, isBgSeed } = computeAdaptiveEdgeMBD(smSample, L, A, B, grad, w, h)
  const validMbd: number[] = []
  for (let i = 0; i < n; i++) {
    if (mbd[i] < 1e5) validMbd.push(mbd[i])
  }
  validMbd.sort((a, b) => a - b)
  const p96 = validMbd.length > 0 ? validMbd[Math.floor(validMbd.length * 0.96)] : 0.5
  if (isSubRect && p96 < 0.12) {
    return null
  }
  const normScale = Math.max(0.15, p96 * 0.7)

  const tol = Math.min(100, Math.max(0, options?.tolerance ?? 24))
  const tolBias = ((tol - 24) / 100) * 0.16

  const fgProb = new Float32Array(n)
  for (let y = 0; y < h; y++) {
    const ny = y / h
    for (let x = 0; x < w; x++) {
      const nx = x / w
      const i = y * w + x
      const mNorm = Math.min(1, mbd[i] / normScale)
      const dx = (nx - 0.5) * 1.45
      const dy = (ny - 0.62) * 1.28
      const spatial = Math.exp(-(dx * dx + dy * dy))
      let p = mNorm * 0.74 + spatial * 0.26 - tolBias * 0.5
      if (isBgSeed[i]) p *= 0.08
      fgProb[i] = Math.max(0, Math.min(1, p))
    }
  }

  const nextProb = new Float32Array(n)
  const fgW = new Float32Array(n)
  const bgW = new Float32Array(n)
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < n; i++) {
      fgW[i] = fgProb[i] > 0.56 ? fgProb[i] : 0
      bgW[i] =
        fgProb[i] < 0.4 || isBgSeed[i]
          ? Math.max(1 - fgProb[i], isBgSeed[i] ? 0.9 : 0)
          : 0
    }
    const fgCenters = fitKMeansLab(L, A, B, fgW, n, 6)
    const bgCenters = fitKMeansLab(L, A, B, bgW, n, 7)

    for (let y = 0; y < h; y++) {
      const ny = y / h
      for (let x = 0; x < w; x++) {
        const nx = x / w
        const i = y * w + x
        const dFg = fgCenters.length
          ? minLabCenterDist(L[i], A[i], B[i], fgCenters)
          : 0.5
        const dBg = bgCenters.length
          ? minLabCenterDist(L[i], A[i], B[i], bgCenters)
          : 0.5
        const colorPost = dBg / (dFg + dBg + 1e-4)
        const mNorm = Math.min(1, mbd[i] / normScale)
        const dx = (nx - 0.5) * 1.45
        const dy = (ny - 0.6) * 1.3
        const spatial = Math.exp(-(dx * dx + dy * dy))
        let combined =
          colorPost * 0.52 +
          mNorm * 0.34 +
          spatial * 0.08 +
          fgProb[i] * 0.06 -
          tolBias * 0.4
        if (isBgSeed[i]) combined *= 0.15
        nextProb[i] = Math.max(0, Math.min(1, combined))
      }
    }

    for (let sp = 0; sp < 4; sp++) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w
        for (let x = 1; x < w - 1; x++) {
          const i = row + x
          let num = nextProb[i] * 1.4
          let den = 1.4
          const cL = L[i]
          const cA = A[i]
          const cB = B[i]
          const cg = grad[i]
          const nbs = [i - 1, i + 1, i - w, i + w]
          for (const nb of nbs) {
            const d2 =
              (L[nb] - cL) ** 2 + 3.2 * ((A[nb] - cA) ** 2 + (B[nb] - cB) ** 2)
            const gPen = Math.max(cg, grad[nb]) > 22 ? 0.004 : 0
            const wEdge = Math.exp(-(d2 + gPen) / 0.004)
            num += nextProb[nb] * wEdge
            den += wEdge
          }
          fgProb[i] = num / den
        }
      }
      nextProb.set(fgProb)
    }
  }

  const fgBin = new Uint8Array(n)
  const threshold = Math.min(0.66, Math.max(0.36, 0.49 + tolBias * 0.5))
  for (let i = 0; i < n; i++) fgBin[i] = fgProb[i] >= threshold ? 1 : 0

  // Keep only primary subject component(s) >= 35% of largest component.
  const compId = new Int32Array(n)
  const compSizes: number[] = [0]
  const q = new Int32Array(n)
  let cid = 0
  for (let i = 0; i < n; i++) {
    if (!fgBin[i] || compId[i]) continue
    cid++
    let sz = 0
    let qh = 0
    let qt = 0
    compId[i] = cid
    q[qt++] = i
    while (qh < qt) {
      const c = q[qh++]
      sz++
      const x = c % w
      const y = (c - x) / w
      if (x > 0 && fgBin[c - 1] && !compId[c - 1]) {
        compId[c - 1] = cid
        q[qt++] = c - 1
      }
      if (x + 1 < w && fgBin[c + 1] && !compId[c + 1]) {
        compId[c + 1] = cid
        q[qt++] = c + 1
      }
      if (y > 0 && fgBin[c - w] && !compId[c - w]) {
        compId[c - w] = cid
        q[qt++] = c - w
      }
      if (y + 1 < h && fgBin[c + w] && !compId[c + w]) {
        compId[c + w] = cid
        q[qt++] = c + w
      }
    }
    compSizes.push(sz)
  }
  let maxComp = 0
  for (let c = 1; c <= cid; c++) {
    if (compSizes[c] > maxComp) maxComp = compSizes[c]
  }
  if (maxComp === 0) {
    return null
  }
  for (let i = 0; i < n; i++) {
    if (compId[i] && compSizes[compId[i]] < maxComp * 0.35) fgBin[i] = 0
  }

  // Fill enclosed interior holes <= 3.5% of image area cleanly.
  const bgReach = new Uint8Array(n)
  let qh = 0
  let qt = 0
  const pushBg = (idx: number) => {
    if (!bgReach[idx] && !fgBin[idx]) {
      bgReach[idx] = 1
      q[qt++] = idx
    }
  }
  for (let x = 0; x < w; x++) {
    pushBg(x)
    pushBg((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    pushBg(y * w)
    pushBg(y * w + w - 1)
  }
  while (qh < qt) {
    const c = q[qh++]
    const x = c % w
    const y = (c - x) / w
    if (x > 0) pushBg(c - 1)
    if (x + 1 < w) pushBg(c + 1)
    if (y > 0) pushBg(c - w)
    if (y + 1 < h) pushBg(c + w)
  }

  const holeVis = new Uint8Array(n)
  const maxHole = Math.floor(n * 0.035)
  for (let i = 0; i < n; i++) {
    if (fgBin[i] || bgReach[i] || holeVis[i]) continue
    const holePixels: number[] = []
    qh = 0
    qt = 0
    holeVis[i] = 1
    q[qt++] = i
    while (qh < qt) {
      const c = q[qh++]
      holePixels.push(c)
      const x = c % w
      const y = (c - x) / w
      if (x > 0 && !fgBin[c - 1] && !bgReach[c - 1] && !holeVis[c - 1]) {
        holeVis[c - 1] = 1
        q[qt++] = c - 1
      }
      if (x + 1 < w && !fgBin[c + 1] && !bgReach[c + 1] && !holeVis[c + 1]) {
        holeVis[c + 1] = 1
        q[qt++] = c + 1
      }
      if (y > 0 && !fgBin[c - w] && !bgReach[c - w] && !holeVis[c - w]) {
        holeVis[c - w] = 1
        q[qt++] = c - w
      }
      if (y + 1 < h && !fgBin[c + w] && !bgReach[c + w] && !holeVis[c + w]) {
        holeVis[c + w] = 1
        q[qt++] = c + w
      }
    }
    if (holePixels.length <= maxHole) {
      for (const hp of holePixels) fgBin[hp] = 1
    }
  }

  // Bilinear upsample + full-res color-guided boundary snapping on transition band.
  const fullAlpha = new Float32Array(total)
  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) * (h / height) - 0.5
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(gy)))
    const y1 = Math.max(0, Math.min(h - 1, y0 + 1))
    const fy = Math.max(0, Math.min(1, gy - y0))
    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) * (w / width) - 0.5
      const x0 = Math.max(0, Math.min(w - 1, Math.floor(gx)))
      const x1 = Math.max(0, Math.min(w - 1, x0 + 1))
      const fx = Math.max(0, Math.min(1, gx - x0))
      const a00 = fgBin[y0 * w + x0]
      const a10 = fgBin[y0 * w + x1]
      const a01 = fgBin[y1 * w + x0]
      const a11 = fgBin[y1 * w + x1]
      fullAlpha[y * width + x] =
        (a00 * (1 - fx) + a10 * fx) * (1 - fy) +
        (a01 * (1 - fx) + a11 * fx) * fy
    }
  }

  const refinedAlpha = new Float32Array(fullAlpha)
  const snapR = Math.max(
    2,
    Math.min(5, Math.ceil(Math.max(width, height) / Math.max(w, h))),
  )
  for (let y = snapR; y < height - snapR; y++) {
    for (let x = snapR; x < width - snapR; x++) {
      const idx = y * width + x
      const a0 = fullAlpha[idx]
      if (a0 <= 0.03 || a0 >= 0.97) continue
      const off = idx * 4
      const cr = pixels[off]
      const cg = pixels[off + 1]
      const cb = pixels[off + 2]

      let fgR = 0
      let fgG = 0
      let fgB = 0
      let fgN = 0
      let bgR = 0
      let bgG = 0
      let bgB = 0
      let bgN = 0
      for (let dy = -snapR; dy <= snapR; dy += 2) {
        for (let dx = -snapR; dx <= snapR; dx += 2) {
          const ni = (y + dy) * width + (x + dx)
          const na = fullAlpha[ni]
          const no = ni * 4
          if (na >= 0.95) {
            fgR += pixels[no]
            fgG += pixels[no + 1]
            fgB += pixels[no + 2]
            fgN++
          } else if (na <= 0.05) {
            bgR += pixels[no]
            bgG += pixels[no + 1]
            bgB += pixels[no + 2]
            bgN++
          }
        }
      }
      if (fgN > 0 && bgN > 0) {
        fgR /= fgN
        fgG /= fgN
        fgB /= fgN
        bgR /= bgN
        bgG /= bgN
        bgB /= bgN
        const dFg = Math.hypot(cr - fgR, cg - fgG, cb - fgB)
        const dBg = Math.hypot(cr - bgR, cg - bgG, cb - bgB)
        const guided = dBg / (dFg + dBg + 1)
        const sharp =
          guided <= 0.25 ? 0 : guided >= 0.72 ? 1 : (guided - 0.25) / 0.47
        refinedAlpha[idx] = sharp * 0.75 + a0 * 0.25
      }
    }
  }

  const out = new Uint8ClampedArray(pixels)
  let removedCount = 0
  for (let i = 0; i < total; i++) {
    const aLin = refinedAlpha[i]
    const aSharp =
      aLin <= 0.12 ? 0 : aLin >= 0.88 ? 1 : (aLin - 0.12) / 0.76
    const off = i * 4
    const nextA = Math.round(out[off + 3] * aSharp)
    if (nextA === 0 && out[off + 3] > 0) removedCount++
    if (nextA === 0) {
      out[off] = 0
      out[off + 1] = 0
      out[off + 2] = 0
      out[off + 3] = 0
    } else {
      out[off + 3] = nextA
    }
  }

  if (removedCount === 0) {
    return { pixels: out, removedCount: 0 }
  }

  const defringed = defringeRgbaEdges(
    out,
    width,
    height,
    options?.defringeRadius ?? 2,
    0.88,
  )
  return { pixels: defringed, removedCount }
}

/**
 * Pure TypeScript offline foreground/background extractor combining:
 * 1. Opaque bounding-box crop & perimeter check (supports placed/imported images inside larger canvases while keeping cutouts/sketches untouched on re-click).
 * 2. Downscaled Adaptive Edge-Aware Minimum Barrier Distance (MBD).
 * 3. Iterative GrabCut-style OKLab K-Means modeling + edge-stopping bilateral propagation.
 * 4. Primary component + small-hole cleanup, full-res color-guided boundary snapping & defringe.
 */
export function removeBackgroundBorderSeeds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options?: BackgroundRemovalOptions,
): BackgroundRemovalResult {
  const total = width * height
  if (width <= 0 || height <= 0 || pixels.length < total * 4) {
    return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
  }

  const bounds = findOpaqueBounds(pixels, width, height)
  if (!bounds || bounds.width < 8 || bounds.height < 8) {
    return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
  }

  const bw = bounds.width
  const bh = bounds.height
  const isSubRect =
    bounds.x !== 0 || bounds.y !== 0 || bw !== width || bh !== height

  let subPixels: Uint8ClampedArray
  if (!isSubRect) {
    subPixels = pixels
  } else {
    subPixels = new Uint8ClampedArray(bw * bh * 4)
    const rowBytes = bw * 4
    for (let y = 0; y < bh; y++) {
      const srcStart = ((bounds.y + y) * width + bounds.x) * 4
      subPixels.set(
        pixels.subarray(srcStart, srcStart + rowBytes),
        y * rowBytes,
      )
    }
  }

  let borderTotal = 0
  let borderOpaque = 0
  for (let x = 0; x < bw; x++) {
    borderTotal += 2
    if (subPixels[x * 4 + 3] > 10) borderOpaque++
    if (subPixels[((bh - 1) * bw + x) * 4 + 3] > 10) borderOpaque++
  }
  for (let y = 1; y < bh - 1; y++) {
    borderTotal += 2
    if (subPixels[y * bw * 4 + 3] > 10) borderOpaque++
    if (subPixels[(y * bw + bw - 1) * 4 + 3] > 10) borderOpaque++
  }

  if (!isSubRect) {
    if (borderTotal === 0 || borderOpaque / borderTotal < 0.15) {
      return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
    }
  } else {
    const inset = Math.min(4, Math.floor(Math.min(bw, bh) / 10))
    const corners: Array<[number, number]> = [
      [inset, inset],
      [bw - 1 - inset, inset],
      [inset, bh - 1 - inset],
      [bw - 1 - inset, bh - 1 - inset],
    ]
    let opaqueCorners = 0
    for (const [cx, cy] of corners) {
      if (subPixels[(cy * bw + cx) * 4 + 3] > 10) opaqueCorners++
    }
    let opaqueInterior = 0
    for (let i = 3; i < subPixels.length; i += 4) {
      if (subPixels[i] > 10) opaqueInterior++
    }
    if (
      bw < 16 ||
      bh < 16 ||
      borderTotal === 0 ||
      borderOpaque / borderTotal < 0.72 ||
      opaqueCorners < 3 ||
      opaqueInterior / (bw * bh) < 0.78
    ) {
      return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
    }
  }

  const coreResult = runBackgroundRemovalCore(
    subPixels,
    bw,
    bh,
    isSubRect,
    options,
  )
  if (!coreResult || coreResult.removedCount === 0) {
    return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
  }

  if (!isSubRect) {
    return coreResult
  }

  const fullOut = new Uint8ClampedArray(total * 4)
  const rowBytes = bw * 4
  for (let y = 0; y < bh; y++) {
    const dstStart = ((bounds.y + y) * width + bounds.x) * 4
    fullOut.set(
      coreResult.pixels.subarray(y * rowBytes, (y + 1) * rowBytes),
      dstStart,
    )
  }
  return { pixels: fullOut, removedCount: coreResult.removedCount }
}

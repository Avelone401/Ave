import {
  defringeRgbaEdges,
  denoiseRgbaBilateral3x3,
  oklabColorDistance,
  rgbToOklab,
} from './floodFill'

export type BackgroundRemovalOptions = {
  tolerance?: number
  defringeRadius?: number
  denoise?: boolean
}

export type BackgroundRemovalResult = {
  pixels: Uint8ClampedArray
  removedCount: number
}

type LabCluster = {
  L: number
  a: number
  b: number
  r: number
  g: number
  blue: number
  count: number
}

function oklabTupleDist(
  L1: number,
  a1: number,
  b1: number,
  L2: number,
  a2: number,
  b2: number,
): number {
  const dL = L1 - L2
  const da = a1 - a2
  const db = b1 - b2
  return Math.sqrt(dL * dL + 2.4 * (da * da + db * db))
}

/**
 * Pure TypeScript offline background remover:
 * 1. Clusters dominant perimeter background colors in OKLab.
 * 2. Runs edge-aware multi-seed region growing from matching border pixels.
 * 3. Softens 1px border transition and runs edge color-decontamination defringe.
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

  const useDenoise = options?.denoise !== false
  const samplePixels = useDenoise
    ? denoiseRgbaBilateral3x3(pixels, width, height, 28)
    : pixels

  // 1. Collect border pixel indices along all 4 perimeter edges.
  const borderIndices: number[] = []
  const borderSeen = new Uint8Array(total)
  const addBorder = (x: number, y: number) => {
    const idx = y * width + x
    if (!borderSeen[idx]) {
      borderSeen[idx] = 1
      borderIndices.push(idx)
    }
  }
  for (let x = 0; x < width; x++) {
    addBorder(x, 0)
    if (height > 1) addBorder(x, height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    addBorder(0, y)
    if (width > 1) addBorder(width - 1, y)
  }

  // Cluster opaque border pixels into up to 4 dominant OKLab background prototypes.
  const clusters: LabCluster[] = []
  const clusterMergeThresh = 0.09
  const stepStride = borderIndices.length > 800 ? 2 : 1
  for (let i = 0; i < borderIndices.length; i += stepStride) {
    const idx = borderIndices[i]
    const off = idx * 4
    if (samplePixels[off + 3] <= 10) continue
    const r = samplePixels[off]
    const g = samplePixels[off + 1]
    const b = samplePixels[off + 2]
    const [L, oa, ob] = rgbToOklab(r, g, b)

    let matched: LabCluster | null = null
    let bestD = Infinity
    for (const c of clusters) {
      const d = oklabTupleDist(L, oa, ob, c.L, c.a, c.b)
      if (d <= clusterMergeThresh && d < bestD) {
        bestD = d
        matched = c
      }
    }

    if (matched) {
      const n = matched.count
      matched.L = (matched.L * n + L) / (n + 1)
      matched.a = (matched.a * n + oa) / (n + 1)
      matched.b = (matched.b * n + ob) / (n + 1)
      matched.r = Math.round((matched.r * n + r) / (n + 1))
      matched.g = Math.round((matched.g * n + g) / (n + 1))
      matched.blue = Math.round((matched.blue * n + b) / (n + 1))
      matched.count = n + 1
    } else if (clusters.length < 16) {
      clusters.push({ L, a: oa, b: ob, r, g, blue: b, count: 1 })
    }
  }

  if (clusters.length === 0) {
    return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
  }

  clusters.sort((a, b) => b.count - a.count)
  const minClusterCount = Math.max(2, Math.floor((borderIndices.length / stepStride) * 0.03))
  const dominant = clusters.slice(0, 4).filter((c, i) => i === 0 || c.count >= minClusterCount)

  const tol = Math.min(100, Math.max(4, options?.tolerance ?? 24))
  const maxDelta = (tol / 100) * 210
  const maxExtendedDelta = maxDelta * 1.25
  const stepBarrier = Math.max(14, maxDelta * 0.5)
  const stepChain = Math.max(6, maxDelta * 0.25)

  const minDistToDominant = (r: number, g: number, b: number, a: number): number => {
    let best = Infinity
    for (const c of dominant) {
      const d = oklabColorDistance(c.r, c.g, c.blue, 255, r, g, b, a)
      if (d < best) best = d
    }
    return best
  }

  // 2. Multi-seed edge-aware BFS starting from perimeter background pixels.
  const removed = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0

  for (const idx of borderIndices) {
    const off = idx * 4
    const a = samplePixels[off + 3]
    if (a === 0) {
      removed[idx] = 1
      queue[tail++] = idx
      continue
    }
    const d = minDistToDominant(
      samplePixels[off],
      samplePixels[off + 1],
      samplePixels[off + 2],
      a,
    )
    if (d <= maxDelta) {
      removed[idx] = 1
      queue[tail++] = idx
    }
  }

  if (tail === 0) {
    return { pixels: new Uint8ClampedArray(pixels), removedCount: 0 }
  }

  const tryVisit = (fromIdx: number, toIdx: number) => {
    if (removed[toIdx]) return
    const toOff = toIdx * 4
    const toA = samplePixels[toOff + 3]
    if (toA === 0) {
      removed[toIdx] = 1
      queue[tail++] = toIdx
      return
    }

    const fromOff = fromIdx * 4
    const fromA = samplePixels[fromOff + 3]
    const toR = samplePixels[toOff]
    const toG = samplePixels[toOff + 1]
    const toB = samplePixels[toOff + 2]

    const domDist = minDistToDominant(toR, toG, toB, toA)
    if (fromA === 0) {
      if (domDist <= maxDelta) {
        removed[toIdx] = 1
        queue[tail++] = toIdx
      }
      return
    }

    const stepDist = oklabColorDistance(
      samplePixels[fromOff],
      samplePixels[fromOff + 1],
      samplePixels[fromOff + 2],
      fromA,
      toR,
      toG,
      toB,
      toA,
    )
    if (stepDist > stepBarrier) return

    if (domDist <= maxDelta || (domDist <= maxExtendedDelta && stepDist <= stepChain)) {
      removed[toIdx] = 1
      queue[tail++] = toIdx
    }
  }

  while (head < tail) {
    const curr = queue[head++]
    const x = curr % width
    const y = (curr - x) / width
    if (x > 0) tryVisit(curr, curr - 1)
    if (x + 1 < width) tryVisit(curr, curr + 1)
    if (y > 0) tryVisit(curr, curr - width)
    if (y + 1 < height) tryVisit(curr, curr + width)
  }

  // 3. Apply removal and slight transition feathering on pixels adjacent to removed background.
  const result = new Uint8ClampedArray(pixels)
  let removedCount = 0
  for (let i = 0; i < total; i++) {
    if (!removed[i]) continue
    const off = i * 4
    if (result[off + 3] > 0) removedCount++
    result[off] = 0
    result[off + 1] = 0
    result[off + 2] = 0
    result[off + 3] = 0
  }

  if (removedCount === 0) {
    return { pixels: result, removedCount: 0 }
  }

  // Gentle anti-aliased boundary alpha feather where boundary pixels still blend with bg color.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (removed[idx]) continue
      const off = idx * 4
      const a = result[off + 3]
      if (a === 0) continue

      const touchesRemoved =
        (x > 0 && removed[idx - 1]) ||
        (x + 1 < width && removed[idx + 1]) ||
        (y > 0 && removed[idx - width]) ||
        (y + 1 < height && removed[idx + width])
      if (!touchesRemoved) continue

      const d = minDistToDominant(result[off], result[off + 1], result[off + 2], 255)
      if (d < maxDelta * 1.45) {
        const ratio = Math.max(0.25, Math.min(1, d / (maxDelta * 1.5)))
        result[off + 3] = Math.round(a * ratio)
      }
    }
  }

  // 4. Automatically clean halo/highlight fringe around newly exposed edges.
  const defringed = defringeRgbaEdges(
    result,
    width,
    height,
    options?.defringeRadius ?? 2,
    0.88,
  )
  return { pixels: defringed, removedCount }
}

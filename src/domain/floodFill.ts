import type { SelectionCombineMode, SelectionMask } from './selection'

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
  const maxDelta = edgeAware
    ? (clampedTol / 100) * 200
    : Math.round((clampedTol / 100) * 255)

  const seedOffset = seedPixelIdx * 4
  let tr = pixels[seedOffset]
  let tg = pixels[seedOffset + 1]
  let tb = pixels[seedOffset + 2]
  let ta = pixels[seedOffset + 3]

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
        if (pixels[off + 3] === 0) continue
        const d = perceptualColorDistance(
          tr,
          tg,
          tb,
          ta,
          pixels[off],
          pixels[off + 1],
          pixels[off + 2],
          pixels[off + 3],
        )
        if (d <= 24) {
          sr += pixels[off]
          sg += pixels[off + 1]
          sb += pixels[off + 2]
          sa += pixels[off + 3]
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

  const maxExtendedDelta = maxDelta * 1.25
  const stepChainLimit = Math.max(6, maxDelta * 0.25)
  const stepEdgeBarrier = Math.max(14, maxDelta * 0.55)

  const matchesSeedOnly = (pixelIdx: number): boolean => {
    if (clipMask && clipMask[pixelIdx] === 0) return false
    const off = pixelIdx * 4
    const a = pixels[off + 3]
    if (ta === 0) return a <= maxDelta
    const dist = perceptualColorDistance(
      tr,
      tg,
      tb,
      ta,
      pixels[off],
      pixels[off + 1],
      pixels[off + 2],
      a,
    )
    return dist <= maxDelta
  }

  const matchesFromNeighbor = (fromIdx: number, toIdx: number): boolean => {
    if (clipMask && clipMask[toIdx] === 0) return false
    const toOff = toIdx * 4
    const a = pixels[toOff + 3]
    if (ta === 0) return a <= maxDelta

    const distFromSeed = perceptualColorDistance(
      tr,
      tg,
      tb,
      ta,
      pixels[toOff],
      pixels[toOff + 1],
      pixels[toOff + 2],
      a,
    )

    if (!edgeAware) {
      return distFromSeed <= maxDelta
    }

    const fromOff = fromIdx * 4
    const stepDist = perceptualColorDistance(
      pixels[fromOff],
      pixels[fromOff + 1],
      pixels[fromOff + 2],
      pixels[fromOff + 3],
      pixels[toOff],
      pixels[toOff + 1],
      pixels[toOff + 2],
      a,
    )

    if (stepDist > stepEdgeBarrier) {
      return false
    }

    return (
      distFromSeed <= maxDelta ||
      (distFromSeed <= maxExtendedDelta && stepDist <= stepChainLimit)
    )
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

        if (x > 0) {
          const left = curr - 1
          if (!selected[left] && matchesFromNeighbor(curr, left)) {
            markPixel(left, x - 1, y)
            queue[tail++] = left
          }
        }
        if (x < width - 1) {
          const right = curr + 1
          if (!selected[right] && matchesFromNeighbor(curr, right)) {
            markPixel(right, x + 1, y)
            queue[tail++] = right
          }
        }
        if (y > 0) {
          const up = curr - width
          if (!selected[up] && matchesFromNeighbor(curr, up)) {
            markPixel(up, x, y - 1)
            queue[tail++] = up
          }
        }
        if (y < height - 1) {
          const down = curr + width
          if (!selected[down] && matchesFromNeighbor(curr, down)) {
            markPixel(down, x, y + 1)
            queue[tail++] = down
          }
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

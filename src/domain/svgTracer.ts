export type SvgTraceOptions = {
  maxColors?: number
  minArea?: number
  simplifyEpsilon?: number
  smooth?: boolean
}

type Pt = { x: number; y: number }

type QuantBin = {
  rSum: number
  gSum: number
  bSum: number
  count: number
}

type PaletteColor = {
  r: number
  g: number
  b: number
  hex: string
  count: number
}

type HalfEdge = {
  sx: number
  sy: number
  ex: number
  ey: number
  dir: number // 0: right, 1: down, 2: left, 3: up
  used: boolean
}

function rgbToHex(r: number, g: number, b: number): string {
  const hr = Math.min(255, Math.max(0, Math.round(r))).toString(16).padStart(2, '0')
  const hg = Math.min(255, Math.max(0, Math.round(g))).toString(16).padStart(2, '0')
  const hb = Math.min(255, Math.max(0, Math.round(b))).toString(16).padStart(2, '0')
  return `#${hr}${hg}${hb}`
}

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return dr * dr + dg * dg + db * db
}

function quantizePalette(
  pixels: Uint8ClampedArray,
  total: number,
  maxColors: number,
): { palette: PaletteColor[]; labels: Int16Array } {
  const bins = new Map<number, QuantBin>()
  const stride = total > 250000 ? 2 : 1

  for (let i = 0; i < total; i += stride) {
    const off = i * 4
    if (pixels[off + 3] < 128) continue
    const r = pixels[off]
    const g = pixels[off + 1]
    const b = pixels[off + 2]
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const existing = bins.get(key)
    if (existing) {
      existing.rSum += r
      existing.gSum += g
      existing.bSum += b
      existing.count++
    } else {
      bins.set(key, { rSum: r, gSum: g, bSum: b, count: 1 })
    }
  }

  const labels = new Int16Array(total)
  labels.fill(-1)
  if (bins.size === 0) return { palette: [], labels }

  const sorted = Array.from(bins.values()).sort((a, b) => b.count - a.count)
  const palette: PaletteColor[] = []
  const mergeDistSq = 28 * 28

  for (const bin of sorted) {
    const r = bin.rSum / bin.count
    const g = bin.gSum / bin.count
    const b = bin.bSum / bin.count

    let merged = false
    for (const c of palette) {
      if (colorDistSq(r, g, b, c.r, c.g, c.b) <= mergeDistSq) {
        const nextCount = c.count + bin.count
        c.r = (c.r * c.count + r * bin.count) / nextCount
        c.g = (c.g * c.count + g * bin.count) / nextCount
        c.b = (c.b * c.count + b * bin.count) / nextCount
        c.count = nextCount
        c.hex = rgbToHex(c.r, c.g, c.b)
        merged = true
        break
      }
    }
    if (!merged && palette.length < maxColors) {
      palette.push({ r, g, b, hex: rgbToHex(r, g, b), count: bin.count })
    }
  }

  for (let i = 0; i < total; i++) {
    const off = i * 4
    if (pixels[off + 3] < 128) continue
    const r = pixels[off]
    const g = pixels[off + 1]
    const b = pixels[off + 2]
    let bestIdx = 0
    let bestDist = Infinity
    for (let p = 0; p < palette.length; p++) {
      const c = palette[p]
      const d = colorDistSq(r, g, b, c.r, c.g, c.b)
      if (d < bestDist) {
        bestDist = d
        bestIdx = p
      }
    }
    labels[i] = bestIdx
  }

  return { palette, labels }
}

function pointToSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function rdpOpen(points: Pt[], epsilon: number): Pt[] {
  if (points.length <= 2) return points
  let maxD = 0
  let maxIdx = 0
  const first = points[0]
  const last = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegDist(points[i], first, last)
    if (d > maxD) {
      maxD = d
      maxIdx = i
    }
  }
  if (maxD <= epsilon) return [first, last]
  const left = rdpOpen(points.slice(0, maxIdx + 1), epsilon)
  const right = rdpOpen(points.slice(maxIdx), epsilon)
  return [...left.slice(0, -1), ...right]
}

function simplifyClosedLoop(points: Pt[], epsilon: number): Pt[] {
  if (points.length <= 4 || epsilon <= 0) return points
  // Split at the two most distant vertices so closed RDP preserves overall shape cleanly.
  let splitIdx = Math.floor(points.length / 2)
  let bestDist = -1
  const anchor = points[0]
  for (let i = 1; i < points.length; i++) {
    const d = (points[i].x - anchor.x) ** 2 + (points[i].y - anchor.y) ** 2
    if (d > bestDist) {
      bestDist = d
      splitIdx = i
    }
  }
  const half1 = rdpOpen(points.slice(0, splitIdx + 1), epsilon)
  const half2 = rdpOpen([...points.slice(splitIdx), points[0]], epsilon)
  const merged = [...half1.slice(0, -1), ...half2.slice(0, -1)]
  return merged.length >= 3 ? merged : points
}

function computeLoopArea(loop: Pt[]): number {
  let area = 0
  const n = loop.length
  for (let i = 0; i < n; i++) {
    const a = loop[i]
    const b = loop[(i + 1) % n]
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) * 0.5
}

function extractColorLoops(
  labels: Int16Array,
  targetColor: number,
  width: number,
  height: number,
): Pt[][] {
  const vStride = width + 1
  const outByVertex = new Map<number, HalfEdge[]>()
  const allEdges: HalfEdge[] = []

  const addEdge = (sx: number, sy: number, ex: number, ey: number, dir: number) => {
    const edge: HalfEdge = { sx, sy, ex, ey, dir, used: false }
    allEdges.push(edge)
    const vKey = sy * vStride + sx
    let list = outByVertex.get(vKey)
    if (!list) {
      list = []
      outByVertex.set(vKey, list)
    }
    list.push(edge)
  }

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      if (labels[rowOff + x] !== targetColor) continue
      const topOut = y === 0 || labels[rowOff - width + x] !== targetColor
      const rightOut = x + 1 === width || labels[rowOff + x + 1] !== targetColor
      const bottomOut = y + 1 === height || labels[rowOff + width + x] !== targetColor
      const leftOut = x === 0 || labels[rowOff + x - 1] !== targetColor

      if (topOut) addEdge(x, y, x + 1, y, 0)
      if (rightOut) addEdge(x + 1, y, x + 1, y + 1, 1)
      if (bottomOut) addEdge(x + 1, y + 1, x, y + 1, 2)
      if (leftOut) addEdge(x, y + 1, x, y, 3)
    }
  }

  const loops: Pt[][] = []
  for (const startEdge of allEdges) {
    if (startEdge.used) continue
    const rawPts: Pt[] = []
    let curr: HalfEdge | undefined = startEdge

    while (curr && !curr.used) {
      curr.used = true
      rawPts.push({ x: curr.sx, y: curr.sy })
      const nextList = outByVertex.get(curr.ey * vStride + curr.ex)
      if (!nextList) break

      // Prefer leftmost turn to handle diagonal checker vertices without crossing.
      const dirOrder = [
        (curr.dir + 3) % 4,
        curr.dir,
        (curr.dir + 1) % 4,
        (curr.dir + 2) % 4,
      ]
      let nextEdge: HalfEdge | undefined
      for (const desiredDir of dirOrder) {
        nextEdge = nextList.find((e) => !e.used && e.dir === desiredDir)
        if (nextEdge) break
      }
      curr = nextEdge
    }

    if (rawPts.length < 4) continue
    // Drop collinear vertices along axis-aligned runs before simplification.
    const corners: Pt[] = []
    const n = rawPts.length
    for (let i = 0; i < n; i++) {
      const prev = rawPts[(i - 1 + n) % n]
      const cur = rawPts[i]
      const next = rawPts[(i + 1) % n]
      const dx1 = cur.x - prev.x
      const dy1 = cur.y - prev.y
      const dx2 = next.x - cur.x
      const dy2 = next.y - cur.y
      if (dx1 * dy2 !== dy1 * dx2) {
        corners.push(cur)
      }
    }
    if (corners.length >= 3) {
      loops.push(corners)
    }
  }

  return loops
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function formatLoopPath(points: Pt[], smooth: boolean): string {
  const n = points.length
  if (n < 3) return ''
  if (!smooth || n < 4) {
    const segs = [`M${fmt(points[0].x)} ${fmt(points[0].y)}`]
    for (let i = 1; i < n; i++) {
      segs.push(`L${fmt(points[i].x)} ${fmt(points[i].y)}`)
    }
    segs.push('Z')
    return segs.join('')
  }

  // Smooth closed quadratic Bezier through edge midpoints.
  const firstMidX = (points[n - 1].x + points[0].x) * 0.5
  const firstMidY = (points[n - 1].y + points[0].y) * 0.5
  const parts = [`M${fmt(firstMidX)} ${fmt(firstMidY)}`]
  for (let i = 0; i < n; i++) {
    const p = points[i]
    const next = points[(i + 1) % n]
    const mx = (p.x + next.x) * 0.5
    const my = (p.y + next.y) * 0.5
    parts.push(`Q${fmt(p.x)} ${fmt(p.y)} ${fmt(mx)} ${fmt(my)}`)
  }
  parts.push('Z')
  return parts.join('')
}

/**
 * Pure TypeScript raster-to-SVG vectorizer:
 * Quantizes opaque pixels into compact color regions, traces exact boundary loops
 * (preserving holes), simplifies with RDP, and outputs a valid standalone `<svg>`.
 */
export function traceRgbaToSvg(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options?: SvgTraceOptions,
): string {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const maxColors = Math.max(1, Math.min(64, options?.maxColors ?? 16))
  const minArea = Math.max(1, options?.minArea ?? 4)
  const epsilon = Math.max(0, options?.simplifyEpsilon ?? 1.25)
  const smooth = options?.smooth !== false

  const total = w * h
  if (pixels.length < total * 4) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"></svg>`
  }

  const { palette, labels } = quantizePalette(pixels, total, maxColors)
  const pathElements: string[] = []

  for (let ci = 0; ci < palette.length; ci++) {
    const loops = extractColorLoops(labels, ci, w, h)
    const dParts: string[] = []

    for (const loop of loops) {
      if (computeLoopArea(loop) < minArea) continue
      const simplified = simplifyClosedLoop(loop, epsilon)
      if (simplified.length < 3 || computeLoopArea(simplified) < minArea * 0.5) continue
      const sub = formatLoopPath(simplified, smooth)
      if (sub) dParts.push(sub)
    }

    if (dParts.length > 0) {
      pathElements.push(
        `  <path fill="${palette[ci].hex}" fill-rule="evenodd" d="${dParts.join('')}" />`,
      )
    }
  }

  const body = pathElements.length > 0 ? `\n${pathElements.join('\n')}\n` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`
}

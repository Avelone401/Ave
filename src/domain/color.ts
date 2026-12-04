export type HsvColor = {
  h: number // 0..360
  s: number // 0..100
  v: number // 0..100
}

export type Point2D = {
  x: number
  y: number
}

export type TriangleVertices = {
  hue: Point2D
  white: Point2D
  black: Point2D
}

export const DEFAULT_HSV_COLOR: HsvColor = { h: 0, s: 0, v: 0 }

export const MAX_RECENT_COLORS = 10

/** Validates `#RRGGBB` and normalizes to lowercase `#rrggbb`, or returns `null`. */
export function normalizeHexColor(hex: string): string | null {
  if (typeof hex !== 'string') return null
  const trimmed = hex.trim()
  const body = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  if (!/^[0-9a-fA-F]{6}$/.test(body)) return null
  return `#${body.toLowerCase()}`
}

/** Moves a valid `#RRGGBB` color to the front of `recent` (deduplicated, MRU capped at `max`). */
export function pushRecentColor(
  recent: readonly string[],
  hex: string,
  max = MAX_RECENT_COLORS,
): string[] {
  const normalized = normalizeHexColor(hex)
  if (!normalized || max <= 0) return [...recent]
  if (recent[0]?.toLowerCase() === normalized) {
    return recent.slice(0, max)
  }
  const out = [normalized]
  for (const entry of recent) {
    const clean = normalizeHexColor(entry)
    if (!clean || clean === normalized || out.includes(clean)) continue
    out.push(clean)
    if (out.length >= max) break
  }
  return out
}

/** Filters & deduplicates a persisted list of hex color strings safely. */
export function sanitizeRecentColors(
  raw: unknown,
  max = MAX_RECENT_COLORS,
): string[] {
  if (!Array.isArray(raw) || max <= 0) return []
  const out: string[] = []
  for (const item of raw) {
    const clean = typeof item === 'string' ? normalizeHexColor(item) : null
    if (!clean || out.includes(clean)) continue
    out.push(clean)
    if (out.length >= max) break
  }
  return out
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function clampHsv(hsv: HsvColor): HsvColor {
  const rawH = Number.isFinite(hsv.h) ? ((hsv.h % 360) + 360) % 360 : 0
  const rawS = Number.isFinite(hsv.s) ? clamp(hsv.s, 0, 100) : 0
  const rawV = Number.isFinite(hsv.v) ? clamp(hsv.v, 0, 100) : 0
  return {
    h: Math.round(rawH) % 360,
    s: Math.round(rawS),
    v: Math.round(rawV),
  }
}

export function hsvToRgb(hsv: HsvColor): { r: number; g: number; b: number } {
  const h = Number.isFinite(hsv.h) ? ((hsv.h % 360) + 360) % 360 : 0
  const s = clamp(Number.isFinite(hsv.s) ? hsv.s : 0, 0, 100) / 100
  const v = clamp(Number.isFinite(hsv.v) ? hsv.v : 0, 0, 100) / 100

  const c = v * s
  const sector = h / 60
  const x = c * (1 - Math.abs((sector % 2) - 1))
  const m = v - c

  let r1 = 0
  let g1 = 0
  let b1 = 0
  if (sector < 1) {
    r1 = c
    g1 = x
  } else if (sector < 2) {
    r1 = x
    g1 = c
  } else if (sector < 3) {
    g1 = c
    b1 = x
  } else if (sector < 4) {
    g1 = x
    b1 = c
  } else if (sector < 5) {
    r1 = x
    b1 = c
  } else {
    r1 = c
    b1 = x
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  }
}

export function hsvToHex(hsv: HsvColor): string {
  const { r, g, b } = hsvToRgb(hsv)
  const toHex = (n: number) => clamp(n, 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function hexToHsv(hex: string): HsvColor {
  const clean = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { ...DEFAULT_HSV_COLOR }
  }

  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  let h = 0
  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6)
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2)
    } else {
      h = 60 * ((r - g) / delta + 4)
    }
  }
  if (h < 0) h += 360

  const s = max === 0 ? 0 : (delta / max) * 100
  const v = max * 100

  return clampHsv({ h, s, v })
}

export function hueDegreesToAngleRad(hueDeg: number): number {
  return ((hueDeg - 90) * Math.PI) / 180
}

export function getTriangleVertices(
  cx: number,
  cy: number,
  radius: number,
  hueDeg: number,
): TriangleVertices {
  const base = hueDegreesToAngleRad(hueDeg)
  const step = (2 * Math.PI) / 3
  return {
    hue: {
      x: cx + radius * Math.cos(base),
      y: cy + radius * Math.sin(base),
    },
    white: {
      x: cx + radius * Math.cos(base + step),
      y: cy + radius * Math.sin(base + step),
    },
    black: {
      x: cx + radius * Math.cos(base + 2 * step),
      y: cy + radius * Math.sin(base + 2 * step),
    },
  }
}

function closestPointOnSegment(p: Point2D, a: Point2D, b: Point2D): Point2D {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const lenSq = abx * abx + aby * aby
  if (lenSq === 0) return a
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1)
  return { x: a.x + t * abx, y: a.y + t * aby }
}

function distSq(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

function barycentric(p: Point2D, a: Point2D, b: Point2D, c: Point2D) {
  const v0x = b.x - a.x
  const v0y = b.y - a.y
  const v1x = c.x - a.x
  const v1y = c.y - a.y
  const v2x = p.x - a.x
  const v2y = p.y - a.y

  const denom = v0x * v1y - v1x * v0y
  if (Math.abs(denom) < 1e-8) {
    return { wA: 0, wB: 0, wC: 1 }
  }
  const wB = (v2x * v1y - v1x * v2y) / denom
  const wC = (v0x * v2y - v2x * v0y) / denom
  const wA = 1 - wB - wC
  return { wA, wB, wC }
}

export function pointToSvInTriangle(
  px: number,
  py: number,
  vertices: TriangleVertices,
): { s: number; v: number } {
  const { hue, white, black } = vertices
  const p = { x: px, y: py }
  let weights = barycentric(p, hue, white, black)

  if (weights.wA < 0 || weights.wB < 0 || weights.wC < 0) {
    const candidates = [
      closestPointOnSegment(p, hue, white),
      closestPointOnSegment(p, white, black),
      closestPointOnSegment(p, black, hue),
    ]
    let best = candidates[0]
    let bestD = distSq(p, best)
    for (let i = 1; i < candidates.length; i++) {
      const d = distSq(p, candidates[i])
      if (d < bestD) {
        best = candidates[i]
        bestD = d
      }
    }
    weights = barycentric(best, hue, white, black)
  }

  const wA = Math.max(0, weights.wA)
  const wB = Math.max(0, weights.wB)
  const sumAB = wA + wB
  const v = clamp(sumAB * 100, 0, 100)
  const s = sumAB <= 1e-6 ? 0 : clamp((wA / sumAB) * 100, 0, 100)

  return { s: Math.round(s), v: Math.round(v) }
}

export function svToPointInTriangle(
  s: number,
  v: number,
  vertices: TriangleVertices,
): Point2D {
  const sNorm = clamp(s, 0, 100) / 100
  const vNorm = clamp(v, 0, 100) / 100

  const wA = vNorm * sNorm
  const wB = vNorm * (1 - sNorm)
  const wC = 1 - vNorm

  return {
    x: wA * vertices.hue.x + wB * vertices.white.x + wC * vertices.black.x,
    y: wA * vertices.hue.y + wB * vertices.white.y + wC * vertices.black.y,
  }
}

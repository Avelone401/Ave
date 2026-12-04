export type SelectionPoint = {
  x: number
  y: number
}

export type SelectionBounds = {
  x: number
  y: number
  width: number
  height: number
}

export type SelectionTransform = {
  tx: number
  ty: number
  scaleX: number
  scaleY: number
  rotation: number // radians
}

export type SelectionMode = 'idle' | 'move' | 'scale' | 'rotate'

export type SelectionCombineMode = 'replace' | 'add' | 'subtract'

export type CutoutPayload = {
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  originX: number // center x in canvas space
  originY: number // center y in canvas space
}

export type SelectionMask = {
  x: number
  y: number
  width: number
  height: number
  data: Uint8Array // 0 or 255 per pixel inside [width * height]
}

export type SelectionState = {
  polygon: SelectionPoint[]
  bounds: SelectionBounds
  layerId: string
  mode: SelectionMode
  transform: SelectionTransform
  mask?: SelectionMask
  outlinePath?: string
}

export const DEFAULT_SELECTION_TRANSFORM: SelectionTransform = {
  tx: 0,
  ty: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
}

export function isIdentityTransform(t: SelectionTransform): boolean {
  return (
    Math.abs(t.tx) < 0.01 &&
    Math.abs(t.ty) < 0.01 &&
    Math.abs(t.scaleX - 1) < 0.001 &&
    Math.abs(t.scaleY - 1) < 0.001 &&
    Math.abs(t.rotation) < 0.001
  )
}

export function simplifyPolygon(
  points: SelectionPoint[],
  minDist = 3,
): SelectionPoint[] {
  if (points.length <= 2) return points.map((p) => ({ x: p.x, y: p.y }))
  const result: SelectionPoint[] = [{ x: points[0].x, y: points[0].y }]
  const minDistSq = minDist * minDist

  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1]
    const curr = points[i]
    const dx = curr.x - prev.x
    const dy = curr.y - prev.y
    if (dx * dx + dy * dy >= minDistSq) {
      result.push({ x: curr.x, y: curr.y })
    }
  }
  return result
}

export function computePolygonBounds(
  points: SelectionPoint[],
): SelectionBounds | null {
  if (points.length < 3) return null

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }

  const width = maxX - minX
  const height = maxY - minY
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 4 || height < 4) {
    return null
  }

  return { x: minX, y: minY, width, height }
}

export function createRectPolygon(bounds: SelectionBounds): SelectionPoint[] {
  return [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
  ]
}

export function pointInSelectionBounds(
  x: number,
  y: number,
  bounds: SelectionBounds,
  transform: SelectionTransform,
  padding = 6,
): boolean {
  const cx = bounds.x + bounds.width / 2
  const cy = bounds.y + bounds.height / 2

  const dx = x - (cx + transform.tx)
  const dy = y - (cy + transform.ty)

  const cos = Math.cos(-transform.rotation)
  const sin = Math.sin(-transform.rotation)
  const rx = dx * cos - dy * sin
  const ry = dx * sin + dy * cos

  const sx = Math.abs(transform.scaleX) < 1e-6 ? 1e-6 : transform.scaleX
  const sy = Math.abs(transform.scaleY) < 1e-6 ? 1e-6 : transform.scaleY
  const lx = rx / sx
  const ly = ry / sy

  return (
    Math.abs(lx) <= bounds.width / 2 + padding &&
    Math.abs(ly) <= bounds.height / 2 + padding
  )
}

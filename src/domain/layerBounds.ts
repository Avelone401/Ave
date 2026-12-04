import type { SelectionTransform } from './selection'
import type { CanvasOp } from './stroke'

export type LayerRect = {
  x: number
  y: number
  width: number
  height: number
}

/** Returns the bounding rectangle containing both `a` and `b`. */
export function unionLayerRects(a: LayerRect, b: LayerRect): LayerRect {
  const minX = Math.min(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxX = Math.max(a.x + a.width, b.x + b.width)
  const maxY = Math.max(a.y + a.height, b.y + b.height)
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

function transformedCutoutBounds(
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  transform: SelectionTransform,
  pad = 2,
): LayerRect {
  const hw = width / 2
  const hh = height / 2
  const cos = Math.cos(transform.rotation)
  const sin = Math.sin(transform.rotation)
  const sx = transform.scaleX
  const sy = transform.scaleY
  const tx = centerX + transform.tx
  const ty = centerY + transform.ty

  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ]

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const [lx, ly] of corners) {
    const px = lx * sx
    const py = ly * sy
    const wx = tx + px * cos - py * sin
    const wy = ty + px * sin + py * cos
    if (wx < minX) minX = wx
    if (wx > maxX) maxX = wx
    if (wy < minY) minY = wy
    if (wy > maxY) maxY = wy
  }

  const x0 = Math.floor(minX - pad)
  const y0 = Math.floor(minY - pad)
  const x1 = Math.ceil(maxX + pad)
  const y1 = Math.ceil(maxY + pad)
  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0),
    height: Math.max(1, y1 - y0),
  }
}

/**
 * Computes the logical bounding rect needed by a single `CanvasOp` on `layerId`,
 * or `null` if the operation cannot place pixels outside existing bounds.
 */
export function computeOpLayerBounds(op: CanvasOp, layerId: string): LayerRect | null {
  switch (op.kind) {
    case 'stroke': {
      if (op.layerId !== layerId || op.tool !== 'brush' || op.points.length === 0) {
        return null
      }
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const pt of op.points) {
        if (pt.x < minX) minX = pt.x
        if (pt.x > maxX) maxX = pt.x
        if (pt.y < minY) minY = pt.y
        if (pt.y > maxY) maxY = pt.y
      }
      const pad = Math.ceil(op.brush.size * 1.15) + 4
      const x0 = Math.floor(minX - pad)
      const y0 = Math.floor(minY - pad)
      const x1 = Math.ceil(maxX + pad)
      const y1 = Math.ceil(maxY + pad)
      return {
        x: x0,
        y: y0,
        width: Math.max(1, x1 - x0),
        height: Math.max(1, y1 - y0),
      }
    }

    case 'stamp-cutout':
      if (op.layerId !== layerId) return null
      return transformedCutoutBounds(op.width, op.height, op.x, op.y, op.transform, 2)

    case 'transform-selection':
      if (op.layerId !== layerId) return null
      return transformedCutoutBounds(
        op.width,
        op.height,
        op.originX,
        op.originY,
        op.transform,
        2,
      )

    case 'separate-layer':
      if (op.targetLayerId !== layerId) return null
      return transformedCutoutBounds(op.width, op.height, op.x, op.y, op.transform, 2)

    case 'apply-effect':
      if (op.layerId !== layerId) return null
      return {
        x: Math.floor(op.offsetX ?? 0),
        y: Math.floor(op.offsetY ?? 0),
        width: Math.max(1, Math.ceil(op.width)),
        height: Math.max(1, Math.ceil(op.height)),
      }

    case 'merge-down':
      if (op.targetLayerId !== layerId) return null
      return {
        x: Math.floor(op.offsetX ?? 0),
        y: Math.floor(op.offsetY ?? 0),
        width: Math.max(1, Math.ceil(op.width)),
        height: Math.max(1, Math.ceil(op.height)),
      }

    case 'clear-polygon':
    case 'delete-layer':
      return null
  }
}

function clampAxisInterval(
  minVal: number,
  maxVal: number,
  docSize: number,
  maxDim: number,
): [number, number] {
  const effectiveMax = Math.max(docSize, maxDim)
  let lo = Math.min(0, Math.floor(minVal))
  let hi = Math.max(docSize, Math.ceil(maxVal))
  if (hi - lo <= effectiveMax) return [lo, hi]

  // Keep `[0, docSize]` guaranteed inside the clamped interval while preserving nearby overflow.
  const spare = effectiveMax - docSize
  const leftOver = -lo
  const rightOver = hi - docSize
  const totalOver = leftOver + rightOver
  if (totalOver > 0) {
    const keepLeft = Math.round((leftOver / totalOver) * spare)
    const keepRight = spare - keepLeft
    lo = -keepLeft
    hi = docSize + keepRight
  }
  return [lo, hi]
}

/**
 * Computes the offscreen layer buffer rect needed to hold the document canvas,
 * an optional existing base buffer, and every replay op for `layerId`.
 */
export function computeRequiredLayerRect(
  docWidth: number,
  docHeight: number,
  baseRect: LayerRect | null,
  ops: readonly CanvasOp[],
  layerId: string,
  maxDim = 8192,
): LayerRect {
  let acc: LayerRect = { x: 0, y: 0, width: docWidth, height: docHeight }
  if (baseRect) {
    acc = unionLayerRects(acc, baseRect)
  }
  for (const op of ops) {
    const opBounds = computeOpLayerBounds(op, layerId)
    if (opBounds) {
      acc = unionLayerRects(acc, opBounds)
    }
  }

  const [x0, x1] = clampAxisInterval(acc.x, acc.x + acc.width, docWidth, maxDim)
  const [y0, y1] = clampAxisInterval(acc.y, acc.y + acc.height, docHeight, maxDim)
  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0),
    height: Math.max(1, y1 - y0),
  }
}

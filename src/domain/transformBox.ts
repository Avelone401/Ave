import type { SelectionBounds, SelectionMode, SelectionPoint, SelectionTransform } from './selection'

export type TransformHandleId =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate'

export type ResizeHandleId = Exclude<TransformHandleId, 'rotate'>

export type TransformHitTarget = TransformHandleId | 'body' | null

export type TransformBoxGeometry = {
  center: SelectionPoint
  corners: [SelectionPoint, SelectionPoint, SelectionPoint, SelectionPoint]
  handles: Record<TransformHandleId, SelectionPoint>
  widthPx: number
  heightPx: number
  angleDeg: number
  ux: SelectionPoint
  uy: SelectionPoint
  halfW: number
  halfH: number
}

const HANDLE_GRID: ReadonlyArray<{ id: ResizeHandleId; hx: -1 | 0 | 1; hy: -1 | 0 | 1 }> = [
  { id: 'nw', hx: -1, hy: -1 },
  { id: 'n', hx: 0, hy: -1 },
  { id: 'ne', hx: 1, hy: -1 },
  { id: 'e', hx: 1, hy: 0 },
  { id: 'se', hx: 1, hy: 1 },
  { id: 's', hx: 0, hy: 1 },
  { id: 'sw', hx: -1, hy: 1 },
  { id: 'w', hx: -1, hy: 0 },
]

const CORNER_IDS: readonly ResizeHandleId[] = ['nw', 'ne', 'se', 'sw']
const EDGE_IDS: readonly ResizeHandleId[] = ['n', 'e', 's', 'w']

const HANDLE_BASE_DEG: Record<ResizeHandleId, number> = {
  e: 0,
  w: 0,
  se: 45,
  nw: 45,
  s: 90,
  n: 90,
  sw: 135,
  ne: 135,
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function handleCoords(id: ResizeHandleId): { hx: -1 | 0 | 1; hy: -1 | 0 | 1 } {
  const found = HANDLE_GRID.find((item) => item.id === id)
  return found ?? { hx: 1, hy: 1 }
}

/**
 * Computes world-space corners, 8 resize handles, and top rotation stem position
 * for a selection transform box scaled to remain easy to grab at any zoom level.
 */
export function computeTransformBoxGeometry(
  bounds: SelectionBounds,
  transform: SelectionTransform,
  viewScale: number,
): TransformBoxGeometry {
  const safeScale = Math.max(0.05, Number.isFinite(viewScale) ? viewScale : 1)
  const cos = Math.cos(transform.rotation)
  const sin = Math.sin(transform.rotation)
  const ux: SelectionPoint = { x: cos, y: sin }
  const uy: SelectionPoint = { x: -sin, y: cos }

  const widthPx = Math.max(1, bounds.width * Math.abs(transform.scaleX))
  const heightPx = Math.max(1, bounds.height * Math.abs(transform.scaleY))
  const halfW = widthPx / 2
  const halfH = heightPx / 2

  const center: SelectionPoint = {
    x: bounds.x + bounds.width / 2 + transform.tx,
    y: bounds.y + bounds.height / 2 + transform.ty,
  }

  const toWorld = (lx: number, ly: number): SelectionPoint => ({
    x: center.x + lx * ux.x + ly * uy.x,
    y: center.y + lx * ux.y + ly * uy.y,
  })

  const handles = {
    nw: toWorld(-halfW, -halfH),
    n: toWorld(0, -halfH),
    ne: toWorld(halfW, -halfH),
    e: toWorld(halfW, 0),
    se: toWorld(halfW, halfH),
    s: toWorld(0, halfH),
    sw: toWorld(-halfW, halfH),
    w: toWorld(-halfW, 0),
    rotate: toWorld(0, -(halfH + 26 / safeScale)),
  }

  const rawDeg = ((transform.rotation * 180) / Math.PI) % 360
  const angleDeg = rawDeg > 180 ? rawDeg - 360 : rawDeg <= -180 ? rawDeg + 360 : rawDeg

  return {
    center,
    corners: [handles.nw, handles.ne, handles.se, handles.sw],
    handles,
    widthPx,
    heightPx,
    angleDeg,
    ux,
    uy,
    halfW,
    halfH,
  }
}

/**
 * Hit-tests rotation knob, 8 resize handles, outer corner rotation ring, and box interior.
 * Priority matches Photoshop Free Transform (`Ctrl+T`) and Figma.
 */
export function hitTestTransformBox(
  pt: SelectionPoint,
  bounds: SelectionBounds,
  transform: SelectionTransform,
  viewScale: number,
  activeMode: SelectionMode,
): TransformHitTarget {
  const safeScale = Math.max(0.05, Number.isFinite(viewScale) ? viewScale : 1)
  const geom = computeTransformBoxGeometry(bounds, transform, safeScale)
  const handleHitR = 12 / safeScale
  const rotateKnobHitR = 13 / safeScale
  const outerRotateR = 26 / safeScale

  if (Math.hypot(pt.x - geom.handles.rotate.x, pt.y - geom.handles.rotate.y) <= rotateKnobHitR) {
    return 'rotate'
  }

  for (const id of CORNER_IDS) {
    const h = geom.handles[id]
    if (Math.hypot(pt.x - h.x, pt.y - h.y) <= handleHitR) {
      return id
    }
  }

  for (const id of EDGE_IDS) {
    const h = geom.handles[id]
    if (Math.hypot(pt.x - h.x, pt.y - h.y) <= handleHitR) {
      return id
    }
  }

  const dx = pt.x - geom.center.x
  const dy = pt.y - geom.center.y
  const localX = dx * geom.ux.x + dy * geom.ux.y
  const localY = dx * geom.uy.x + dy * geom.uy.y
  const insideBox = Math.abs(localX) <= geom.halfW && Math.abs(localY) <= geom.halfH

  if (!insideBox) {
    for (const id of CORNER_IDS) {
      const h = geom.handles[id]
      if (Math.hypot(pt.x - h.x, pt.y - h.y) <= outerRotateR) {
        return 'rotate'
      }
    }
    if (activeMode === 'rotate') {
      return 'rotate'
    }
    return null
  }

  return 'body'
}

/**
 * Computes the new `SelectionTransform` while dragging one of the 8 resize handles.
 * Anchors the opposite corner/edge (or center when `fromCenter` / `Alt` is held),
 * keeping the anchor stationary even when rotated or horizontally flipped.
 */
export function computeHandleResizeTransform(params: {
  bounds: SelectionBounds
  startTransform: SelectionTransform
  handle: ResizeHandleId
  pointer: SelectionPoint
  proportional: boolean
  fromCenter: boolean
}): SelectionTransform {
  const { bounds, startTransform, handle, pointer, proportional, fromCenter } = params
  const safeW = Math.max(1, bounds.width)
  const safeH = Math.max(1, bounds.height)
  const signX = startTransform.scaleX < 0 ? -1 : 1
  const signY = startTransform.scaleY < 0 ? -1 : 1
  const startAbsX = clamp(Math.abs(startTransform.scaleX), 0.05, 10)
  const startAbsY = clamp(Math.abs(startTransform.scaleY), 0.05, 10)
  const startW = safeW * startAbsX
  const startH = safeH * startAbsY

  const cos = Math.cos(startTransform.rotation)
  const sin = Math.sin(startTransform.rotation)
  const ux: SelectionPoint = { x: cos, y: sin }
  const uy: SelectionPoint = { x: -sin, y: cos }

  const cx0 = bounds.x + bounds.width / 2
  const cy0 = bounds.y + bounds.height / 2
  const startC: SelectionPoint = {
    x: cx0 + startTransform.tx,
    y: cy0 + startTransform.ty,
  }

  const { hx, hy } = handleCoords(handle)
  const anchor: SelectionPoint = fromCenter
    ? startC
    : {
        x: startC.x + (-hx * (startW / 2)) * ux.x + (-hy * (startH / 2)) * uy.x,
        y: startC.y + (-hx * (startW / 2)) * ux.y + (-hy * (startH / 2)) * uy.y,
      }

  const vx = pointer.x - anchor.x
  const vy = pointer.y - anchor.y
  const projX = vx * ux.x + vy * ux.y
  const projY = vx * uy.x + vy * uy.y
  const mult = fromCenter ? 2 : 1

  let newAbsX = startAbsX
  let newAbsY = startAbsY

  if (hx !== 0 && hy !== 0) {
    if (proportional) {
      const diagX = hx * startW
      const diagY = hy * startH
      const diagLenSq = diagX * diagX + diagY * diagY
      const rawFactor =
        diagLenSq > 0 ? ((projX * mult) * diagX + (projY * mult) * diagY) / diagLenSq : 1
      const minFactor = Math.max(0.05 / startAbsX, 0.05 / startAbsY)
      const maxFactor = Math.min(10 / startAbsX, 10 / startAbsY)
      const factor = clamp(rawFactor, minFactor, maxFactor)
      newAbsX = startAbsX * factor
      newAbsY = startAbsY * factor
    } else {
      const rawW = Math.max(safeW * 0.05, hx * projX * mult)
      const rawH = Math.max(safeH * 0.05, hy * projY * mult)
      newAbsX = clamp(rawW / safeW, 0.05, 10)
      newAbsY = clamp(rawH / safeH, 0.05, 10)
    }
  } else if (hx !== 0) {
    const rawW = Math.max(safeW * 0.05, hx * projX * mult)
    newAbsX = clamp(rawW / safeW, 0.05, 10)
  } else if (hy !== 0) {
    const rawH = Math.max(safeH * 0.05, hy * projY * mult)
    newAbsY = clamp(rawH / safeH, 0.05, 10)
  }

  let newCenter = startC
  if (!fromCenter) {
    const newW = safeW * newAbsX
    const newH = safeH * newAbsY
    newCenter = {
      x: anchor.x + (hx * (newW / 2)) * ux.x + (hy * (newH / 2)) * uy.x,
      y: anchor.y + (hx * (newW / 2)) * ux.y + (hy * (newH / 2)) * uy.y,
    }
  }

  return {
    ...startTransform,
    tx: newCenter.x - cx0,
    ty: newCenter.y - cy0,
    scaleX: signX * newAbsX,
    scaleY: signY * newAbsY,
  }
}

/** Computes updated rotation transform around center, optionally snapping to 15° steps. */
export function computeRotateTransform(params: {
  bounds: SelectionBounds
  startTransform: SelectionTransform
  startAngle: number
  pointer: SelectionPoint
  snap15: boolean
}): SelectionTransform {
  const { bounds, startTransform, startAngle, pointer, snap15 } = params
  const cx = bounds.x + bounds.width / 2 + startTransform.tx
  const cy = bounds.y + bounds.height / 2 + startTransform.ty
  const angle = Math.atan2(pointer.y - cy, pointer.x - cx)
  let nextRotation = startTransform.rotation + (angle - startAngle)
  if (snap15) {
    const step = Math.PI / 12
    nextRotation = Math.round(nextRotation / step) * step
  }
  return {
    ...startTransform,
    rotation: nextRotation,
  }
}

/** Computes updated translation transform, optionally constraining to H/V axis (`Shift`). */
export function computeMoveTransform(params: {
  startTransform: SelectionTransform
  dx: number
  dy: number
  constrainAxis: boolean
}): SelectionTransform {
  const { startTransform, dx, dy, constrainAxis } = params
  let useDx = dx
  let useDy = dy
  if (constrainAxis) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      useDy = 0
    } else {
      useDx = 0
    }
  }
  return {
    ...startTransform,
    tx: startTransform.tx + useDx,
    ty: startTransform.ty + useDy,
  }
}

/** Returns CSS cursor appropriate for the hovered Free Transform target and rotation. */
export function getTransformCursor(target: TransformHitTarget, rotationRad: number): string {
  if (!target) return ''
  if (target === 'body') return 'move'
  if (target === 'rotate') return 'grab'
  const baseDeg = HANDLE_BASE_DEG[target]
  const totalDeg = (baseDeg + (rotationRad * 180) / Math.PI)
  const norm = ((totalDeg % 180) + 180) % 180
  if (norm < 22.5 || norm >= 157.5) return 'ew-resize'
  if (norm < 67.5) return 'nwse-resize'
  if (norm < 112.5) return 'ns-resize'
  return 'nesw-resize'
}

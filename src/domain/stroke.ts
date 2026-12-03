import type { SelectionPoint, SelectionTransform } from './selection'

export interface StrokePoint {
  x: number // canvas space, not screen space
  y: number
  pressure: number // 0..1, default 0.5 when unsupported
}

export type Tool = 'brush' | 'eraser' | 'select'

export interface BrushConfig {
  size: number // px at 100% zoom
  opacity: number // 0..1
  softness: number // 0..1
  color: string // '#000000' default
}

export interface Stroke {
  id: string
  layerId: string
  tool: 'brush' | 'eraser'
  brush: BrushConfig
  points: StrokePoint[]
}

export type StrokeOp = Stroke & { kind: 'stroke' }

export type ClearPolygonOp = {
  kind: 'clear-polygon'
  id: string
  layerId: string
  polygon: SelectionPoint[]
}

export type StampCutoutOp = {
  kind: 'stamp-cutout'
  id: string
  layerId: string
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  x: number // center x in canvas space
  y: number // center y in canvas space
  transform: SelectionTransform
}

export type TransformSelectionOp = {
  kind: 'transform-selection'
  id: string
  layerId: string
  clearPolygon: SelectionPoint[]
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  originX: number
  originY: number
  transform: SelectionTransform
}

export type SeparateLayerOp = {
  kind: 'separate-layer'
  id: string
  sourceLayerId: string
  targetLayerId: string
  clearPolygon: SelectionPoint[]
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  x: number // center x in canvas space
  y: number // center y in canvas space
  transform: SelectionTransform
}

export type CanvasOp =
  | StrokeOp
  | ClearPolygonOp
  | StampCutoutOp
  | TransformSelectionOp
  | SeparateLayerOp

export const MIN_BRUSH_SIZE = 1
export const MAX_BRUSH_SIZE = 200

export function clampBrushSize(size: number): number {
  return Math.min(MAX_BRUSH_SIZE, Math.max(MIN_BRUSH_SIZE, Math.round(size)))
}

export function stepBrushSize(currentSize: number, direction: -1 | 1): number {
  if (direction < 0) {
    const step = currentSize <= 20 ? 1 : 5
    return clampBrushSize(currentSize - step)
  }
  const step = currentSize < 20 ? 1 : 5
  return clampBrushSize(currentSize + step)
}

// Default configs used to initialise brush and eraser state.
export const DEFAULT_BRUSH_CONFIG: BrushConfig = {
  size: 28,
  opacity: 1,
  softness: 0.12,
  color: '#000000',
}

export const DEFAULT_ERASER_CONFIG: BrushConfig = {
  size: 36,
  opacity: 1,
  softness: 0.05,
  color: '#000000',
}

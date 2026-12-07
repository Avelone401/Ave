import type { Layer } from './layer'
import type { SelectionMask, SelectionPoint, SelectionTransform } from './selection'

export interface StrokePoint {
  x: number // canvas space, not screen space
  y: number
  pressure: number // 0..1, default 0.5 when unsupported
}

export type Tool =
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'eyedropper'
  | 'select'
  | 'wand'
  | 'object-select'

export type BrushKind =
  | 'pen'
  | 'sharp'
  | 'sketch'
  | 'ink'
  | 'marker'
  | 'airbrush'
  | 'pixel'

export interface BrushConfig {
  kind?: BrushKind
  size: number // px at 100% zoom
  opacity: number // 0.01..1
  softness: number // 0..1
  pressureEnabled?: boolean
  stabilizer?: number // 0..1
  pigmentMix?: boolean
  color: string // '#000000' default
}

export type BrushPreset = {
  id: BrushKind
  name: string
  config: BrushConfig
}

export interface Stroke {
  id: string
  layerId: string
  tool: 'brush' | 'eraser'
  brush: BrushConfig
  points: StrokePoint[]
  alphaLocked?: boolean
}

export type StrokeOp = Stroke & { kind: 'stroke' }

export type ClearPolygonOp = {
  kind: 'clear-polygon'
  id: string
  layerId: string
  polygon: SelectionPoint[]
  clearMask?: SelectionMask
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
  alphaLocked?: boolean
}

export type TransformSelectionOp = {
  kind: 'transform-selection'
  id: string
  layerId: string
  clearPolygon: SelectionPoint[]
  clearMask?: SelectionMask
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
  clearMask?: SelectionMask
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  x: number // center x in canvas space
  y: number // center y in canvas space
  transform: SelectionTransform
}

export type ApplyEffectOp = {
  kind: 'apply-effect'
  id: string
  layerId: string
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  offsetX?: number
  offsetY?: number
}

export type DeleteLayerOp = {
  kind: 'delete-layer'
  id: string
  layerId: string
  layer: Layer
  index: number
  previousActiveLayerId: string
  clearedChildClippingId?: string
}

export type MergeDownOp = {
  kind: 'merge-down'
  id: string
  sourceLayerId: string
  sourceLayer: Layer
  sourceIndex: number
  targetLayerId: string
  cutoutId: string
  width: number
  height: number
  pixels: Uint8ClampedArray
  offsetX?: number
  offsetY?: number
}

export type CanvasOp =
  | StrokeOp
  | ClearPolygonOp
  | StampCutoutOp
  | TransformSelectionOp
  | SeparateLayerOp
  | ApplyEffectOp
  | DeleteLayerOp
  | MergeDownOp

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

/**
 * Standardizes brush diameter across all brush kinds and eraser:
 * - At nominal/mouse pressure (0.5) or when pressure is disabled, EVERY brush
 *   renders at exact `size` px diameter (`1.0 * size`).
 * - With stylus pressure enabled (`0..1`), scales smoothly around `1.0` at `p = 0.5`.
 */
export function computeBrushDiameter(
  size: number,
  kind: BrushKind,
  pressure: number,
  pressureEnabled?: boolean,
): number {
  const safeSize = Math.max(1, size)
  if (pressureEnabled === false) return safeSize
  const p = Math.min(1, Math.max(0, Number.isFinite(pressure) ? pressure : 0.5))
  const factor =
    kind === 'ink'
      ? 0.15 + 1.7 * p // 0.15..1.85, exact 1.0 at p=0.5
      : 0.2 + 1.6 * p // 0.20..1.80, exact 1.0 at p=0.5
  return Math.max(1, safeSize * factor)
}

export const DEFAULT_BRUSH_PRESETS: readonly BrushPreset[] = [
  {
    id: 'pen',
    name: 'Kalem',
    config: {
      kind: 'pen',
      size: 28,
      opacity: 1,
      softness: 0.12,
      pressureEnabled: true,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'sharp',
    name: 'Keskin Kalem',
    config: {
      kind: 'sharp',
      size: 6,
      opacity: 1,
      softness: 0,
      pressureEnabled: true,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'sketch',
    name: 'Eskiz Kalem',
    config: {
      kind: 'sketch',
      size: 18,
      opacity: 0.72,
      softness: 0.25,
      pressureEnabled: true,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'ink',
    name: 'Mürekkep',
    config: {
      kind: 'ink',
      size: 16,
      opacity: 1,
      softness: 0.02,
      pressureEnabled: true,
      stabilizer: 0.25,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'marker',
    name: 'Marker',
    config: {
      kind: 'marker',
      size: 42,
      opacity: 0.6,
      softness: 0.06,
      pressureEnabled: false,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'airbrush',
    name: 'Airbrush',
    config: {
      kind: 'airbrush',
      size: 72,
      opacity: 0.24,
      softness: 0.88,
      pressureEnabled: true,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
  {
    id: 'pixel',
    name: 'Pixel',
    config: {
      kind: 'pixel',
      size: 12,
      opacity: 1,
      softness: 0,
      pressureEnabled: false,
      stabilizer: 0,
      pigmentMix: false,
      color: '#000000',
    },
  },
]

// Default configs used to initialise brush and eraser state.
export const DEFAULT_BRUSH_CONFIG: BrushConfig = {
  ...DEFAULT_BRUSH_PRESETS[0].config,
}

export const DEFAULT_ERASER_CONFIG: BrushConfig = {
  kind: 'pen',
  size: 36,
  opacity: 1,
  softness: 0.05,
  pressureEnabled: true,
  color: '#000000',
}

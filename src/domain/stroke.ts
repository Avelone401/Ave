export interface StrokePoint {
  x: number // canvas space, not screen space
  y: number
  pressure: number // 0..1, default 0.5 when unsupported
}

export type Tool = 'brush' | 'eraser'

export interface BrushConfig {
  size: number // px at 100% zoom
  opacity: number // 0..1
  softness: number // 0..1
  color: string // '#000000' for v0.1
}

export interface Stroke {
  id: string
  layerId: string
  tool: Tool
  brush: BrushConfig
  points: StrokePoint[]
}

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

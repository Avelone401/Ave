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
  tool: Tool
  brush: BrushConfig
  points: StrokePoint[]
}

// Fixed for v0.1 — no brush settings UI, no presets (Rule 002).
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

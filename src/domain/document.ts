export const DEFAULT_CANVAS_WIDTH = 2048
export const DEFAULT_CANVAS_HEIGHT = 2048
export const MIN_CANVAS_DIMENSION = 64
export const MAX_CANVAS_DIMENSION = 6000
export const DEFAULT_DOCUMENT_DPI = 150
export const DEFAULT_BIT_DEPTH = 8 as const
export const DOCUMENT_MEMORY_BUDGET_BYTES = 3_000_000_000
export const DEFAULT_DOCUMENT_NAME = 'Adsız Çizim'

export type BitDepth = 8 | 16

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export type LoadedLayerBitmap = {
  layerId: string
  pngBytes: Uint8Array
  offsetX: number
  offsetY: number
}

export type DocumentPreset = {
  id: string
  name: string
  width: number
  height: number
  dpi: number
}

export type NewDocumentSpec = {
  width: number
  height: number
  dpi: number
  bitDepth: BitDepth
  documentName?: string
}

export const DOCUMENT_PRESETS: readonly DocumentPreset[] = [
  { id: 'square-2k', name: 'Kare', width: 2048, height: 2048, dpi: 150 },
  { id: 'square-4k', name: 'Kare (4K)', width: 4096, height: 4096, dpi: 150 },
  { id: 'square-5k', name: 'Kare (büyük)', width: 5000, height: 5000, dpi: 150 },
  { id: 'landscape-6k', name: 'Yatay', width: 6000, height: 4000, dpi: 150 },
  { id: 'portrait-6k', name: 'Dikey', width: 4000, height: 6000, dpi: 150 },
  { id: 'a4-300', name: 'A4 @ 300 dpi', width: 2480, height: 3508, dpi: 300 },
]

export function clampCanvasDimension(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CANVAS_WIDTH
  return Math.min(MAX_CANVAS_DIMENSION, Math.max(MIN_CANVAS_DIMENSION, Math.round(value)))
}

export function clampDocumentDpi(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DOCUMENT_DPI
  return Math.min(600, Math.max(72, Math.round(value)))
}

/**
 * Computes per-layer RGBA memory footprint and dynamic layer ceiling inside the
 * desktop 3 GB budget (PRD §9.3).
 */
export function computeDynamicLayerEstimate(
  width: number,
  height: number,
  bitDepth: BitDepth,
): {
  bytesPerLayer: number
  perLayerMb: number
  maxLayers: number
} {
  const safeW = clampCanvasDimension(width)
  const safeH = clampCanvasDimension(height)
  const bytesPerPixel = bitDepth === 16 ? 8 : 4
  const bytesPerLayer = safeW * safeH * bytesPerPixel
  const perLayerMb = bytesPerLayer / 1_000_000
  const maxLayers = Math.max(1, Math.floor(DOCUMENT_MEMORY_BUDGET_BYTES / bytesPerLayer))
  return {
    bytesPerLayer,
    perLayerMb,
    maxLayers,
  }
}

/** Extracts a clean display name without directory or file extension. */
export function extractDocumentNameFromPath(pathOrName: string): string {
  const normalized = pathOrName.replace(/\\/g, '/')
  const parts = normalized.split('/')
  const fileName = parts[parts.length - 1]?.trim() ?? ''
  if (!fileName) return DEFAULT_DOCUMENT_NAME
  const withoutExt = fileName.replace(/\.(ora|png|jpe?g|webp|bmp)$/i, '').trim()
  return withoutExt || DEFAULT_DOCUMENT_NAME
}

/** Computes the next sequential Turkish default layer number safely past loaded layers. */
export function computeNextLayerNumber(layers: Array<{ name: string }>): number {
  let maxNum = layers.length
  for (const layer of layers) {
    const match = /^Katman\s+(\d+)$/i.exec(layer.name.trim())
    if (match) {
      const parsed = Number.parseInt(match[1], 10)
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed
      }
    }
  }
  return maxNum + 1
}

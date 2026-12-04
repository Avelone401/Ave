export const DEFAULT_CANVAS_WIDTH = 2048
export const DEFAULT_CANVAS_HEIGHT = 2048
export const MAX_CANVAS_DIMENSION = 5000
export const DEFAULT_DOCUMENT_DPI = 150
export const DEFAULT_DOCUMENT_NAME = 'Adsız Çizim'

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export type LoadedLayerBitmap = {
  layerId: string
  pngBytes: Uint8Array
  offsetX: number
  offsetY: number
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

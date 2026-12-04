import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  MAX_CANVAS_DIMENSION,
  decodeOra,
  encodeOra,
  type BrushKind,
  type Layer,
  type OraParsedDocument,
} from '@/domain'

import type { LayerCanvasBuffer } from './renderOp'

function clampDimension(value: number, maxDim = MAX_CANVAS_DIMENSION): number {
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_CANVAS_WIDTH
  return Math.min(maxDim, Math.max(1, Math.round(value)))
}

async function canvasToBlobBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, quality)
  })
  if (!blob) {
    throw new Error(`Tuval görüntüsü (${mime}) kodlanamadı.`)
  }
  return new Uint8Array(await blob.arrayBuffer())
}

/** Inflates raw DEFLATE ZIP entries using the browser/WebView2 DecompressionStream API. */
export async function inflateRawBrowser(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Bu ortamda DEFLATE sıkıştırma açıcı desteklenmiyor.')
  }
  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)
  await writer.write(copy)
  await writer.close()

  const response = new Response(stream.readable)
  const buf = await response.arrayBuffer()
  return new Uint8Array(buf)
}

/** Decodes `.ora` bytes in browser/WebView2 using native DEFLATE inflation. */
export function decodeOraBytes(bytes: Uint8Array): Promise<OraParsedDocument> {
  return decodeOra(bytes, inflateRawBrowser)
}

/** Exports any canvas at exact logical pixel dimensions (without HiDPI multiplier). */
export async function canvasToImageBytes(
  sourceCanvas: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  mime: 'image/png' | 'image/jpeg',
  background?: string,
  quality?: number,
  maxDim = MAX_CANVAS_DIMENSION,
): Promise<Uint8Array> {
  const w = clampDimension(targetWidth, maxDim)
  const h = clampDimension(targetHeight, maxDim)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')
  if (!ctx) {
    out.width = 0
    out.height = 0
    throw new Error('Görüntü çıkışı için 2D tuval bağlamı oluşturulamadı.')
  }

  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
  }
  ctx.drawImage(sourceCanvas, 0, 0, w, h)

  try {
    return await canvasToBlobBytes(out, mime, quality)
  } finally {
    out.width = 0
    out.height = 0
  }
}

/** Encodes a raw RGBA pixel buffer into lossless PNG bytes at exact pixel dimensions. */
export async function rgbaToPngBytes(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Uint8Array> {
  const w = clampDimension(width)
  const h = clampDimension(height)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')
  if (!ctx) {
    out.width = 0
    out.height = 0
    throw new Error('PNG kodlaması için 2D tuval bağlamı oluşturulamadı.')
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0)
  try {
    return await canvasToBlobBytes(out, 'image/png')
  } finally {
    out.width = 0
    out.height = 0
  }
}

/** Generates a transparent PNG at exact document dimensions for an empty layer. */
export async function createEmptyTransparentPng(
  width: number,
  height: number,
): Promise<Uint8Array> {
  const w = clampDimension(width)
  const h = clampDimension(height)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  try {
    return await canvasToBlobBytes(out, 'image/png')
  } finally {
    out.width = 0
    out.height = 0
  }
}

/** Creates an OpenRaster thumbnail PNG fitted inside maxDim × maxDim (default 256). */
export async function createThumbnailPng(
  compositeCanvas: HTMLCanvasElement,
  docWidth: number,
  docHeight: number,
  maxDim = 256,
): Promise<Uint8Array> {
  const w = clampDimension(docWidth)
  const h = clampDimension(docHeight)
  const scale = Math.min(1, maxDim / Math.max(w, h))
  const thumbW = Math.max(1, Math.round(w * scale))
  const thumbH = Math.max(1, Math.round(h * scale))
  return canvasToImageBytes(compositeCanvas, thumbW, thumbH, 'image/png', '#ffffff')
}

/** Decodes PNG or JPEG bytes to exact pixel dimensions and normalized PNG bytes. */
export async function decodeImageBytesToDimensions(
  bytes: Uint8Array,
  mime: string,
): Promise<{ width: number; height: number; pngBytes: Uint8Array }> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: mime })
  const bitmap = await createImageBitmap(blob)
  try {
    const width = Math.min(
      MAX_CANVAS_DIMENSION,
      Math.max(1, Math.round(bitmap.width || DEFAULT_CANVAS_WIDTH)),
    )
    const height = Math.min(
      MAX_CANVAS_DIMENSION,
      Math.max(1, Math.round(bitmap.height || DEFAULT_CANVAS_HEIGHT)),
    )
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      canvas.width = 0
      canvas.height = 0
      throw new Error('Görüntü içe aktarma tuvali oluşturulamadı.')
    }
    ctx.drawImage(bitmap, 0, 0, width, height)
    try {
      const pngBytes = await canvasToBlobBytes(canvas, 'image/png')
      return { width, height, pngBytes }
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    bitmap.close()
  }
}

/** Decodes an image file and fits it proportionally within maxWidth × maxHeight RGBA pixels. */
export async function decodeImageBytesToRgbaFit(
  bytes: Uint8Array,
  mime: string,
  maxWidth: number,
  maxHeight: number,
): Promise<{ width: number; height: number; pixels: Uint8ClampedArray }> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: mime })
  const bitmap = await createImageBitmap(blob)
  try {
    const srcW = Math.max(1, bitmap.width || 1)
    const srcH = Math.max(1, bitmap.height || 1)
    const scale = Math.min(1, maxWidth / srcW, maxHeight / srcH)
    const targetW = Math.max(1, Math.round(srcW * scale))
    const targetH = Math.max(1, Math.round(srcH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      canvas.width = 0
      canvas.height = 0
      throw new Error('Görsel içe aktarma tuvali oluşturulamadı.')
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH)
    try {
      const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, targetW, targetH).data)
      return { width: targetW, height: targetH, pixels }
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    bitmap.close()
  }
}

export async function encodeOraFromLayerCanvases(params: {
  width: number
  height: number
  dpi: number
  layers: Layer[]
  layerCanvases: Map<string, LayerCanvasBuffer>
  compositeCanvas: HTMLCanvasElement
  activeLayerId: string
  activeBrushId: BrushKind
}): Promise<Uint8Array> {
  const { width, height, dpi, layers, layerCanvases, compositeCanvas, activeLayerId, activeBrushId } =
    params

  let emptyPngPromise: Promise<Uint8Array> | null = null
  const getEmptyPng = () => {
    if (!emptyPngPromise) {
      emptyPngPromise = createEmptyTransparentPng(width, height)
    }
    return emptyPngPromise
  }

  const encodedLayers = await Promise.all(
    layers.map(async (layer) => {
      const buf = layerCanvases.get(layer.id)
      if (!buf) {
        return { layer, pngBytes: await getEmptyPng(), offsetX: 0, offsetY: 0 }
      }
      const pngBytes = await canvasToImageBytes(
        buf.canvas,
        buf.width,
        buf.height,
        'image/png',
        undefined,
        undefined,
        14000,
      )
      return { layer, pngBytes, offsetX: buf.x, offsetY: buf.y }
    }),
  )

  const [mergedPng, thumbnailPng] = await Promise.all([
    canvasToImageBytes(compositeCanvas, width, height, 'image/png', '#ffffff'),
    createThumbnailPng(compositeCanvas, width, height, 256),
  ])

  return encodeOra({
    width,
    height,
    dpi,
    layers: encodedLayers,
    activeLayerId,
    activeBrushId,
    mergedPng,
    thumbnailPng,
    appVersion: '0.8.0',
  })
}

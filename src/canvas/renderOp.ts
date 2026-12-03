import type {
  CanvasOp,
  CutoutPayload,
  SelectionBounds,
  SelectionPoint,
  SelectionTransform,
} from '@/domain'
import { renderStroke } from './renderStroke'

function clearPolygon(ctx: CanvasRenderingContext2D, polygon: SelectionPoint[]) {
  if (polygon.length < 3) return
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.moveTo(polygon[0].x, polygon[0].y)
  for (let i = 1; i < polygon.length; i++) {
    ctx.lineTo(polygon[i].x, polygon[i].y)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function getStampCanvas(
  stampCache: Map<string, HTMLCanvasElement>,
  cutoutId: string,
  width: number,
  height: number,
  pixels: Uint8ClampedArray,
): HTMLCanvasElement {
  let cached = stampCache.get(cutoutId)
  if (cached) return cached

  cached = document.createElement('canvas')
  cached.width = Math.max(1, width)
  cached.height = Math.max(1, height)
  const ctx = cached.getContext('2d')
  if (ctx && width > 0 && height > 0) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
  }
  stampCache.set(cutoutId, cached)
  return cached
}

export function drawCutoutTransformed(
  ctx: CanvasRenderingContext2D,
  stampCache: Map<string, HTMLCanvasElement>,
  cutout: Pick<CutoutPayload, 'cutoutId' | 'width' | 'height' | 'pixels'>,
  centerX: number,
  centerY: number,
  transform: SelectionTransform,
) {
  if (cutout.width <= 0 || cutout.height <= 0) return
  const stamp = getStampCanvas(
    stampCache,
    cutout.cutoutId,
    cutout.width,
    cutout.height,
    cutout.pixels,
  )

  ctx.save()
  ctx.translate(centerX + transform.tx, centerY + transform.ty)
  ctx.rotate(transform.rotation)
  ctx.scale(transform.scaleX, transform.scaleY)
  ctx.drawImage(stamp, -cutout.width / 2, -cutout.height / 2, cutout.width, cutout.height)
  ctx.restore()
}

export function renderCutoutPreview(
  ctx: CanvasRenderingContext2D,
  stampCache: Map<string, HTMLCanvasElement>,
  clearPoly: SelectionPoint[],
  cutout: CutoutPayload,
  transform: SelectionTransform,
) {
  clearPolygon(ctx, clearPoly)
  drawCutoutTransformed(
    ctx,
    stampCache,
    cutout,
    cutout.originX,
    cutout.originY,
    transform,
  )
}

export function renderLayerOp(
  ctx: CanvasRenderingContext2D,
  op: CanvasOp,
  layerId: string,
  stampCache: Map<string, HTMLCanvasElement>,
) {
  switch (op.kind) {
    case 'stroke':
      if (op.layerId === layerId) renderStroke(ctx, op)
      return

    case 'clear-polygon':
      if (op.layerId === layerId) clearPolygon(ctx, op.polygon)
      return

    case 'stamp-cutout':
      if (op.layerId === layerId) {
        drawCutoutTransformed(ctx, stampCache, op, op.x, op.y, op.transform)
      }
      return

    case 'transform-selection':
      if (op.layerId === layerId) {
        clearPolygon(ctx, op.clearPolygon)
        drawCutoutTransformed(
          ctx,
          stampCache,
          op,
          op.originX,
          op.originY,
          op.transform,
        )
      }
      return

    case 'separate-layer':
      if (op.sourceLayerId === layerId) {
        clearPolygon(ctx, op.clearPolygon)
      }
      if (op.targetLayerId === layerId) {
        drawCutoutTransformed(ctx, stampCache, op, op.x, op.y, op.transform)
      }
      return
  }
}

export function extractCutoutFromCanvas(
  layerCanvas: HTMLCanvasElement | undefined,
  dpr: number,
  polygon: SelectionPoint[],
  bounds: SelectionBounds,
): CutoutPayload {
  const w = Math.max(1, Math.ceil(bounds.width))
  const h = Math.max(1, Math.ceil(bounds.height))
  const cutoutId = `cutout-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const originX = bounds.x + w / 2
  const originY = bounds.y + h / 2

  if (!layerCanvas || polygon.length < 3) {
    return {
      cutoutId,
      width: w,
      height: h,
      pixels: new Uint8ClampedArray(w * h * 4),
      originX,
      originY,
    }
  }

  const temp = document.createElement('canvas')
  temp.width = w
  temp.height = h
  const ctx = temp.getContext('2d')
  if (!ctx) {
    return {
      cutoutId,
      width: w,
      height: h,
      pixels: new Uint8ClampedArray(w * h * 4),
      originX,
      originY,
    }
  }

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(polygon[0].x - bounds.x, polygon[0].y - bounds.y)
  for (let i = 1; i < polygon.length; i++) {
    ctx.lineTo(polygon[i].x - bounds.x, polygon[i].y - bounds.y)
  }
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(
    layerCanvas,
    bounds.x * dpr,
    bounds.y * dpr,
    w * dpr,
    h * dpr,
    0,
    0,
    w,
    h,
  )
  ctx.restore()

  const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data)
  temp.width = 0
  temp.height = 0

  return { cutoutId, width: w, height: h, pixels, originX, originY }
}

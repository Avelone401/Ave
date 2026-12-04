import type {
  CanvasOp,
  CutoutPayload,
  LayerRect,
  SelectionBounds,
  SelectionMask,
  SelectionPoint,
  SelectionTransform,
  Stroke,
} from '@/domain'
import { renderStroke } from './renderStroke'

export type LayerCanvasBuffer = LayerRect & {
  canvas: HTMLCanvasElement
}

const maskCanvasCache = new WeakMap<Uint8Array, HTMLCanvasElement>()
let alphaLockScratchCanvas: HTMLCanvasElement | null = null

function getAlphaLockScratchCanvas(width: number, height: number): HTMLCanvasElement {
  if (!alphaLockScratchCanvas) {
    alphaLockScratchCanvas = document.createElement('canvas')
  }
  if (alphaLockScratchCanvas.width < width) alphaLockScratchCanvas.width = width
  if (alphaLockScratchCanvas.height < height) alphaLockScratchCanvas.height = height
  return alphaLockScratchCanvas
}

/**
 * Renders a brush stroke while preserving the layer's existing alpha silhouette
 * (`Alpha Lock`). Erasers are ignored while Alpha Lock is active.
 */
export function renderStrokeWithAlphaLock(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
) {
  if (stroke.tool === 'eraser' || stroke.points.length === 0) return

  const pxW = ctx.canvas.width
  const pxH = ctx.canvas.height
  if (pxW <= 0 || pxH <= 0) return

  if (stroke.brush.pigmentMix) {
    const preImg = ctx.getImageData(0, 0, pxW, pxH)
    const preData = preImg.data
    renderStroke(ctx, stroke)
    const postImg = ctx.getImageData(0, 0, pxW, pxH)
    const postData = postImg.data
    for (let i = 3; i < postData.length; i += 4) {
      const preA = preData[i]
      postData[i] = preA
      if (preA === 0) {
        postData[i - 3] = 0
        postData[i - 2] = 0
        postData[i - 1] = 0
      }
    }
    ctx.putImageData(postImg, 0, 0)
    return
  }

  const currentTransform = ctx.getTransform()
  const scratch = getAlphaLockScratchCanvas(pxW, pxH)
  const sCtx = scratch.getContext('2d')
  if (!sCtx) return

  sCtx.save()
  sCtx.setTransform(1, 0, 0, 1, 0, 0)
  sCtx.clearRect(0, 0, pxW, pxH)
  sCtx.setTransform(currentTransform)
  renderStroke(sCtx, stroke)
  sCtx.restore()

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.drawImage(scratch, 0, 0, pxW, pxH, 0, 0, pxW, pxH)
  ctx.restore()
}

function getMaskCanvas(mask: SelectionMask): HTMLCanvasElement {
  const cached = maskCanvasCache.get(mask.data)
  if (cached) return cached

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, mask.width)
  canvas.height = Math.max(1, mask.height)
  const ctx = canvas.getContext('2d')
  if (ctx && mask.width > 0 && mask.height > 0) {
    const img = ctx.createImageData(mask.width, mask.height)
    const rgba = img.data
    for (let i = 0; i < mask.data.length; i++) {
      if (mask.data[i] === 0) continue
      const off = i * 4
      rgba[off] = 0
      rgba[off + 1] = 0
      rgba[off + 2] = 0
      rgba[off + 3] = mask.data[i]
    }
    ctx.putImageData(img, 0, 0)
  }
  maskCanvasCache.set(mask.data, canvas)
  return canvas
}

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

function clearSelectionRegion(
  ctx: CanvasRenderingContext2D,
  polygon: SelectionPoint[],
  mask?: SelectionMask,
) {
  if (mask && mask.width > 0 && mask.height > 0) {
    const maskCanvas = getMaskCanvas(mask)
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.drawImage(maskCanvas, mask.x, mask.y, mask.width, mask.height)
    ctx.restore()
    return
  }
  clearPolygon(ctx, polygon)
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
  clearMask?: SelectionMask,
) {
  clearSelectionRegion(ctx, clearPoly, clearMask)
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
      if (op.layerId === layerId) {
        if (op.alphaLocked) {
          renderStrokeWithAlphaLock(ctx, op)
        } else {
          renderStroke(ctx, op)
        }
      }
      return

    case 'clear-polygon':
      if (op.layerId === layerId) {
        clearSelectionRegion(ctx, op.polygon, op.clearMask)
      }
      return

    case 'stamp-cutout':
      if (op.layerId === layerId) {
        if (op.alphaLocked) {
          ctx.save()
          ctx.globalCompositeOperation = 'source-atop'
          drawCutoutTransformed(ctx, stampCache, op, op.x, op.y, op.transform)
          ctx.restore()
        } else {
          drawCutoutTransformed(ctx, stampCache, op, op.x, op.y, op.transform)
        }
      }
      return

    case 'transform-selection':
      if (op.layerId === layerId) {
        clearSelectionRegion(ctx, op.clearPolygon, op.clearMask)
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
        clearSelectionRegion(ctx, op.clearPolygon, op.clearMask)
      }
      if (op.targetLayerId === layerId) {
        drawCutoutTransformed(ctx, stampCache, op, op.x, op.y, op.transform)
      }
      return

    case 'apply-effect':
      if (op.layerId === layerId) {
        const stamp = getStampCanvas(
          stampCache,
          op.cutoutId,
          op.width,
          op.height,
          op.pixels,
        )
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
        ctx.restore()
        ctx.save()
        ctx.drawImage(stamp, op.offsetX ?? 0, op.offsetY ?? 0, op.width, op.height)
        ctx.restore()
      }
      return

    case 'delete-layer':
      return

    case 'merge-down':
      if (op.targetLayerId === layerId) {
        const stamp = getStampCanvas(
          stampCache,
          op.cutoutId,
          op.width,
          op.height,
          op.pixels,
        )
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
        ctx.restore()
        ctx.save()
        ctx.drawImage(stamp, op.offsetX ?? 0, op.offsetY ?? 0, op.width, op.height)
        ctx.restore()
      }
      return
  }
}

export function extractCutoutFromCanvas(
  layerBuffer: LayerCanvasBuffer | undefined,
  polygon: SelectionPoint[],
  bounds: SelectionBounds,
  mask?: SelectionMask,
): CutoutPayload {
  const w = Math.max(1, Math.ceil(bounds.width))
  const h = Math.max(1, Math.ceil(bounds.height))
  const cutoutId = `cutout-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const originX = bounds.x + w / 2
  const originY = bounds.y + h / 2

  if (!layerBuffer || (!mask && polygon.length < 3)) {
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
  if (!mask) {
    ctx.beginPath()
    ctx.moveTo(polygon[0].x - bounds.x, polygon[0].y - bounds.y)
    for (let i = 1; i < polygon.length; i++) {
      ctx.lineTo(polygon[i].x - bounds.x, polygon[i].y - bounds.y)
    }
    ctx.closePath()
    ctx.clip()
  }
  ctx.drawImage(
    layerBuffer.canvas,
    layerBuffer.x - bounds.x,
    layerBuffer.y - bounds.y,
    layerBuffer.width,
    layerBuffer.height,
  )
  ctx.restore()

  const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data)
  if (mask) {
    const minRow = 0
    const minCol = 0
    const bx = Math.round(bounds.x)
    const by = Math.round(bounds.y)
    for (let row = minRow; row < h; row++) {
      const mRow = by + row - mask.y
      for (let col = minCol; col < w; col++) {
        const mCol = bx + col - mask.x
        const inside =
          mRow >= 0 &&
          mRow < mask.height &&
          mCol >= 0 &&
          mCol < mask.width &&
          mask.data[mRow * mask.width + mCol] > 0
        if (!inside) {
          const off = (row * w + col) * 4
          pixels[off] = 0
          pixels[off + 1] = 0
          pixels[off + 2] = 0
          pixels[off + 3] = 0
        }
      }
    }
  }

  temp.width = 0
  temp.height = 0

  return { cutoutId, width: w, height: h, pixels, originX, originY }
}

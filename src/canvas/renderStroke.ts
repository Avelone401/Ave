import {
  blendPigmentPixel,
  computeBrushDiameter,
  smoothStrokePoints,
  type BrushConfig,
  type BrushKind,
  type Stroke,
  type StrokePoint,
} from '@/domain'

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex
  if (clean.length !== 6) return [0, 0, 0]
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  ]
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

let strokeScratchCanvas: HTMLCanvasElement | null = null
let airbrushMaskCanvas: HTMLCanvasElement | null = null
let floatAlphaPool = new Float32Array(0)

function getScratchCanvas(
  existing: HTMLCanvasElement | null,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement('canvas')
  if (canvas.width < width) canvas.width = width
  if (canvas.height < height) canvas.height = height
  return canvas
}

function getStrokeScratchCanvas(width: number, height: number): HTMLCanvasElement {
  strokeScratchCanvas = getScratchCanvas(strokeScratchCanvas, width, height)
  return strokeScratchCanvas
}

function getAirbrushMaskCanvas(width: number, height: number): HTMLCanvasElement {
  airbrushMaskCanvas = getScratchCanvas(airbrushMaskCanvas, width, height)
  return airbrushMaskCanvas
}

function getFloatBuffer(length: number): Float32Array {
  if (floatAlphaPool.length < length) {
    floatAlphaPool = new Float32Array(length)
  } else {
    floatAlphaPool.fill(0, 0, length)
  }
  return floatAlphaPool
}

function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function unitNoise(seed: number, index: number): number {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x85ebca6b) >>> 0
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35) >>> 0
  x ^= x >>> 16
  return x / 4294967296
}

function computeStrokeBbox(
  points: readonly StrokePoint[],
  brush: BrushConfig,
  kind: BrushKind,
  logicalW: number,
  logicalH: number,
): { minX: number; minY: number; boxW: number; boxH: number } | null {
  let rawMinX = Infinity
  let rawMinY = Infinity
  let rawMaxX = -Infinity
  let rawMaxY = -Infinity
  let maxRadius = 1

  for (let i = 0; i < points.length; i++) {
    const pt = points[i]
    const d = computeBrushDiameter(brush.size, kind, pt.pressure, brush.pressureEnabled)
    const r = Math.max(0.5, d * 0.5)
    if (r > maxRadius) maxRadius = r
    if (pt.x < rawMinX) rawMinX = pt.x
    if (pt.y < rawMinY) rawMinY = pt.y
    if (pt.x > rawMaxX) rawMaxX = pt.x
    if (pt.y > rawMaxY) rawMaxY = pt.y
  }

  const extra = kind === 'sketch' ? maxRadius * 0.55 : 0
  const pad = Math.ceil(maxRadius + extra) + 3
  const minX = Math.max(0, Math.floor(rawMinX - pad))
  const minY = Math.max(0, Math.floor(rawMinY - pad))
  const maxX = Math.min(logicalW, Math.ceil(rawMaxX + pad))
  const maxY = Math.min(logicalH, Math.ceil(rawMaxY + pad))
  const boxW = maxX - minX
  const boxH = maxY - minY
  if (boxW <= 0 || boxH <= 0) return null
  return { minX, minY, boxW, boxH }
}

/** Composites an offscreen RGBA mask canvas onto target ctx using standard or pigment blending. */
function compositeScratchOntoContext(
  ctx: CanvasRenderingContext2D,
  scratch: HTMLCanvasElement,
  minX: number,
  minY: number,
  boxW: number,
  boxH: number,
  dpr: number,
  tool: 'brush' | 'eraser',
  brush: BrushConfig,
  scratchWidthPx: number,
  scratchHeightPx: number,
  opacityAlreadyBaked: boolean,
) {
  const globalAlpha = opacityAlreadyBaked ? 1 : clamp01(brush.opacity)
  if (globalAlpha <= 0) return

  if (tool === 'brush' && brush.pigmentMix === true) {
    const dstX = Math.round(minX * dpr)
    const dstY = Math.round(minY * dpr)
    const dstW = Math.max(1, Math.min(ctx.canvas.width - dstX, Math.round(boxW * dpr)))
    const dstH = Math.max(1, Math.min(ctx.canvas.height - dstY, Math.round(boxH * dpr)))
    if (dstW <= 0 || dstH <= 0) return

    const sCtx = scratch.getContext('2d')
    if (!sCtx) return
    const srcImg = sCtx.getImageData(0, 0, scratchWidthPx, scratchHeightPx).data
    const dstImage = ctx.getImageData(dstX, dstY, dstW, dstH)
    const dst = dstImage.data
    const [cr, cg, cb] = hexToRgbTuple(brush.color)
    const sameScale = scratchWidthPx === dstW && scratchHeightPx === dstH
    const sxScale = scratchWidthPx / dstW
    const syScale = scratchHeightPx / dstH

    for (let y = 0; y < dstH; y++) {
      const sy = sameScale ? y : Math.min(scratchHeightPx - 1, Math.floor(y * syScale))
      const dstRow = y * dstW
      const srcRow = sy * scratchWidthPx
      for (let x = 0; x < dstW; x++) {
        const sx = sameScale ? x : Math.min(scratchWidthPx - 1, Math.floor(x * sxScale))
        const maskA = srcImg[(srcRow + sx) * 4 + 3]
        if (maskA === 0) continue
        const effSrcA = opacityAlreadyBaked ? maskA : Math.round(maskA * globalAlpha)
        if (effSrcA <= 0) continue
        const dOff = (dstRow + x) * 4
        const [or, og, ob, oa] = blendPigmentPixel(
          dst[dOff],
          dst[dOff + 1],
          dst[dOff + 2],
          dst[dOff + 3],
          cr,
          cg,
          cb,
          effSrcA,
        )
        dst[dOff] = or
        dst[dOff + 1] = og
        dst[dOff + 2] = ob
        dst[dOff + 3] = oa
      }
    }
    ctx.putImageData(dstImage, dstX, dstY)
    return
  }

  ctx.save()
  ctx.globalAlpha = globalAlpha
  ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
  if (kindIsSharpMask(scratchWidthPx, dstSizePx(boxW, dpr))) {
    ctx.imageSmoothingEnabled = false
  }
  ctx.drawImage(scratch, 0, 0, scratchWidthPx, scratchHeightPx, minX, minY, boxW, boxH)
  ctx.restore()
}

function dstSizePx(boxLogical: number, dpr: number): number {
  return Math.round(boxLogical * dpr)
}

function kindIsSharpMask(scratchW: number, expectedHiDpiW: number): boolean {
  return scratchW !== expectedHiDpiW
}

function renderSharpStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  points: readonly StrokePoint[],
) {
  const { brush } = stroke
  if (points.length === 0) return

  const dpr = ctx.getTransform().a || 1
  const logicalW = Math.max(1, Math.ceil(ctx.canvas.width / dpr))
  const logicalH = Math.max(1, Math.ceil(ctx.canvas.height / dpr))

  const bbox = computeStrokeBbox(points, brush, 'sharp', logicalW, logicalH)
  if (!bbox) return
  const { minX, minY, boxW, boxH } = bbox

  const radii = new Float32Array(points.length)
  let minR = Infinity
  let maxR = 0
  for (let i = 0; i < points.length; i++) {
    const r = Math.max(
      0.5,
      computeBrushDiameter(brush.size, 'sharp', points[i].pressure, brush.pressureEnabled) * 0.5,
    )
    radii[i] = r
    if (r < minR) minR = r
    if (r > maxR) maxR = r
  }

  const scratch = getStrokeScratchCanvas(boxW, boxH)
  const sCtx = scratch.getContext('2d')
  if (!sCtx) return

  sCtx.save()
  sCtx.setTransform(1, 0, 0, 1, 0, 0)
  sCtx.clearRect(0, 0, boxW, boxH)
  sCtx.translate(-minX, -minY)
  sCtx.fillStyle = '#000000'
  sCtx.strokeStyle = '#000000'

  const isUniform = Math.abs(maxR - minR) < 0.05
  if (isUniform) {
    const r = radii[0]
    if (points.length === 1) {
      if (r <= 0.6) {
        sCtx.fillRect(Math.floor(points[0].x), Math.floor(points[0].y), 1, 1)
      } else {
        sCtx.beginPath()
        sCtx.arc(points[0].x, points[0].y, r, 0, Math.PI * 2)
        sCtx.fill()
      }
    } else {
      sCtx.lineCap = 'round'
      sCtx.lineJoin = 'round'
      sCtx.lineWidth = Math.max(1, r * 2)
      sCtx.beginPath()
      sCtx.moveTo(points[0].x, points[0].y)
      if (points.length === 2) {
        sCtx.lineTo(points[1].x, points[1].y)
      } else {
        for (let i = 1; i < points.length - 1; i++) {
          const midX = (points[i].x + points[i + 1].x) * 0.5
          const midY = (points[i].y + points[i + 1].y) * 0.5
          sCtx.quadraticCurveTo(points[i].x, points[i].y, midX, midY)
        }
        const last = points[points.length - 1]
        sCtx.lineTo(last.x, last.y)
      }
      sCtx.stroke()
    }
  } else {
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i]
      const p1 = points[i + 1]
      const r0 = radii[i]
      const r1 = radii[i + 1]
      sCtx.beginPath()
      sCtx.arc(p0.x, p0.y, r0, 0, Math.PI * 2)
      sCtx.fill()

      const dx = p1.x - p0.x
      const dy = p1.y - p0.y
      const dist = Math.hypot(dx, dy)
      if (dist > Math.abs(r0 - r1) && dist > 1e-4) {
        const baseAngle = Math.atan2(dy, dx)
        const cosA = Math.max(-1, Math.min(1, (r0 - r1) / dist))
        const alpha = Math.acos(cosA)
        const t0a = baseAngle + alpha
        const t0b = baseAngle - alpha
        sCtx.beginPath()
        sCtx.moveTo(p0.x + Math.cos(t0a) * r0, p0.y + Math.sin(t0a) * r0)
        sCtx.lineTo(p1.x + Math.cos(t0a) * r1, p1.y + Math.sin(t0a) * r1)
        sCtx.lineTo(p1.x + Math.cos(t0b) * r1, p1.y + Math.sin(t0b) * r1)
        sCtx.lineTo(p0.x + Math.cos(t0b) * r0, p0.y + Math.sin(t0b) * r0)
        sCtx.closePath()
        sCtx.fill()
      }
    }
    const lastPt = points[points.length - 1]
    const lastR = radii[points.length - 1]
    sCtx.beginPath()
    sCtx.arc(lastPt.x, lastPt.y, lastR, 0, Math.PI * 2)
    sCtx.fill()
  }
  sCtx.restore()

  const img = sCtx.getImageData(0, 0, boxW, boxH)
  const data = img.data
  const [cr, cg, cb] = hexToRgbTuple(brush.color)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128) {
      data[i] = cr
      data[i + 1] = cg
      data[i + 2] = cb
      data[i + 3] = 255
    } else {
      data[i + 3] = 0
    }
  }
  sCtx.putImageData(img, 0, 0)

  compositeScratchOntoContext(
    ctx,
    scratch,
    minX,
    minY,
    boxW,
    boxH,
    dpr,
    stroke.tool,
    brush,
    boxW,
    boxH,
    false,
  )
}

/**
 * Float32 accumulation + Bayer 4x4 sub-LSB dithered renderer for Airbrush and
 * soft low-opacity strokes. Eliminates 8-bit concentric banding rings completely.
 */
function renderFloatSoftStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  points: readonly StrokePoint[],
  kind: BrushKind,
  dpr: number,
  logicalW: number,
  logicalH: number,
) {
  const { brush } = stroke
  const bbox = computeStrokeBbox(points, brush, kind, logicalW, logicalH)
  if (!bbox) return
  const { minX, minY, boxW, boxH } = bbox

  const buf = getFloatBuffer(boxW * boxH)
  const spacing = Math.max(brush.size * (kind === 'airbrush' ? 0.22 : 0.14), 0.5)
  const isAirbrush = kind === 'airbrush'
  const softness = isAirbrush ? Math.max(brush.softness, 0.72) : brush.softness
  const innerStop = clamp01(1 - softness)
  const maxOpacity = clamp01(brush.opacity)
  const airFlow = Math.min(0.42, Math.max(0.06, maxOpacity * 0.65))

  const stampFloatDab = (pt: StrokePoint) => {
    const diameter = computeBrushDiameter(brush.size, kind, pt.pressure, brush.pressureEnabled)
    const radius = Math.max(0.5, diameter * 0.5)
    const lx = pt.x - minX
    const ly = pt.y - minY
    const x0 = Math.max(0, Math.floor(lx - radius - 1))
    const x1 = Math.min(boxW - 1, Math.ceil(lx + radius + 1))
    const y0 = Math.max(0, Math.floor(ly - radius - 1))
    const y1 = Math.min(boxH - 1, Math.ceil(ly + radius + 1))
    const invR = 1 / radius
    const invOuter = 1 / Math.max(1e-4, 1 - innerStop)

    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - ly) * invR
      const dy2 = dy * dy
      const row = y * boxW
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - lx) * invR
        const d2 = dx * dx + dy2
        if (d2 >= 1) continue
        const d = Math.sqrt(d2)
        let weight = 1
        if (d > innerStop) {
          const u = (d - innerStop) * invOuter
          const t = 1 - u * u
          weight = t * t
        }
        const idx = row + x
        if (isAirbrush) {
          // Smooth exponential build-up capped cleanly at brush.opacity
          const prev = buf[idx]
          const next = 1 - (1 - prev) * (1 - weight * airFlow)
          buf[idx] = next > buf[idx] ? next : buf[idx]
        } else {
          // Uniform max coverage prevents overlapping dark beads at any opacity
          if (weight > buf[idx]) buf[idx] = weight
        }
      }
    }
  }

  if (points.length === 1) {
    stampFloatDab(points[0])
  } else {
    stampFloatDab(points[0])
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]
      const to = points[i]
      const dx = to.x - from.x
      const dy = to.y - from.y
      const dist = Math.hypot(dx, dy)
      const steps = Math.max(1, Math.ceil(dist / spacing))
      for (let s = 1; s <= steps; s++) {
        const t = s / steps
        stampFloatDab({
          x: from.x + dx * t,
          y: from.y + dy * t,
          pressure: from.pressure + (to.pressure - from.pressure) * t,
        })
      }
    }
  }

  const maskCanvas = getAirbrushMaskCanvas(boxW, boxH)
  const mCtx = maskCanvas.getContext('2d')
  if (!mCtx) return
  const img = mCtx.createImageData(boxW, boxH)
  const out = img.data
  const [cr, cg, cb] = hexToRgbTuple(brush.color)

  for (let y = 0; y < boxH; y++) {
    const row = y * boxW
    const by = (y & 3) << 2
    for (let x = 0; x < boxW; x++) {
      const rawCov = buf[row + x]
      if (rawCov <= 1e-4) continue
      const targetCov = isAirbrush ? Math.min(maxOpacity, rawCov * maxOpacity) : rawCov * maxOpacity
      // Ordered Bayer 4x4 sub-LSB dither eliminates 8-bit integer banding at low opacity
      const dither = (BAYER_4X4[by | (x & 3)] + 0.5) / 16 - 0.5
      const qAlpha = Math.max(0, Math.min(255, Math.round(targetCov * 255 + dither)))
      if (qAlpha === 0) continue
      const off = (row + x) * 4
      out[off] = cr
      out[off + 1] = cg
      out[off + 2] = cb
      out[off + 3] = qAlpha
    }
  }
  mCtx.putImageData(img, 0, 0)

  compositeScratchOntoContext(
    ctx,
    maskCanvas,
    minX,
    minY,
    boxW,
    boxH,
    dpr,
    stroke.tool,
    brush,
    boxW,
    boxH,
    true,
  )
}

function drawRadialDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  opacity: number,
  softness: number,
) {
  const innerStop = clamp01(1 - softness)
  if (softness <= 0.02) {
    ctx.fillStyle = hexToRgba(color, opacity)
  } else {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, hexToRgba(color, opacity))
    gradient.addColorStop(innerStop, hexToRgba(color, opacity))
    gradient.addColorStop(1, hexToRgba(color, 0))
    ctx.fillStyle = gradient
  }
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function stampScratchDab(
  sCtx: CanvasRenderingContext2D,
  point: StrokePoint,
  brush: BrushConfig,
  kind: BrushKind,
  seed: number,
  dabIndex: number,
) {
  const diameter = computeBrushDiameter(brush.size, kind, point.pressure, brush.pressureEnabled)

  switch (kind) {
    case 'pixel': {
      const pxSize = Math.max(1, Math.round(diameter))
      const left = Math.floor(point.x - pxSize / 2)
      const top = Math.floor(point.y - pxSize / 2)
      sCtx.fillStyle = hexToRgba(brush.color, 1)
      sCtx.fillRect(left, top, pxSize, pxSize)
      return
    }

    case 'marker': {
      const rx = Math.max(0.5, diameter * 0.5)
      const ry = Math.max(rx * 0.45, 0.5)
      sCtx.save()
      sCtx.translate(point.x, point.y)
      sCtx.rotate(-0.44) // ~-25 deg chisel nib
      sCtx.fillStyle = hexToRgba(brush.color, 1)
      sCtx.beginPath()
      sCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
      sCtx.fill()
      sCtx.restore()
      return
    }

    case 'sketch': {
      const baseRadius = Math.max(0.35, diameter * 0.5)
      const subRadius = Math.max(baseRadius * 0.62, 0.35)
      for (let g = 0; g < 4; g++) {
        const angle = unitNoise(seed, dabIndex * 8 + g * 2) * Math.PI * 2
        const dist = unitNoise(seed, dabIndex * 8 + g * 2 + 1) * baseRadius * 0.34
        drawRadialDab(
          sCtx,
          point.x + Math.cos(angle) * dist,
          point.y + Math.sin(angle) * dist,
          subRadius,
          brush.color,
          0.72,
          Math.max(brush.softness, 0.2),
        )
      }
      return
    }

    case 'ink': {
      const radius = Math.max(0.25, diameter * 0.5)
      drawRadialDab(
        sCtx,
        point.x,
        point.y,
        radius,
        brush.color,
        1,
        Math.min(brush.softness, 0.05),
      )
      return
    }

    case 'pen':
    default: {
      const radius = Math.max(0.25, diameter * 0.5)
      drawRadialDab(sCtx, point.x, point.y, radius, brush.color, 1, brush.softness)
    }
  }
}

function getDabSpacing(brush: BrushConfig, kind: BrushKind): number {
  switch (kind) {
    case 'ink':
      return Math.max(brush.size * 0.12, 0.4)
    case 'marker':
      return Math.max(brush.size * 0.14, 0.6)
    case 'pixel':
      return Math.max(brush.size * 0.35, 1)
    case 'sketch':
      return Math.max(brush.size * 0.18, 0.5)
    case 'pen':
    default:
      return Math.max(brush.size * 0.16, 0.45)
  }
}

/**
 * Pure stroke renderer over a 2D context:
 * Applies stabilizer smoothing, single-stroke offscreen compositing (zero beading
 * at low opacity), Float32 + Bayer dithered softness for Airbrush/soft pens, and
 * optional Kubelka-Munk optical pigment mixing.
 */
export function renderStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { points, brush, tool } = stroke
  if (points.length === 0) return

  const kind: BrushKind = tool === 'eraser' ? 'pen' : (brush.kind ?? 'pen')
  const smoothedPoints = smoothStrokePoints(points, brush.stabilizer ?? 0)

  if (kind === 'sharp') {
    renderSharpStroke(ctx, stroke, smoothedPoints)
    return
  }

  const dpr = ctx.getTransform().a || 1
  const logicalW = Math.max(1, Math.ceil(ctx.canvas.width / dpr))
  const logicalH = Math.max(1, Math.ceil(ctx.canvas.height / dpr))

  if (
    kind === 'airbrush' ||
    (kind === 'pen' && brush.softness >= 0.25 && brush.opacity <= 0.45)
  ) {
    renderFloatSoftStroke(ctx, stroke, smoothedPoints, kind, dpr, logicalW, logicalH)
    return
  }

  const bbox = computeStrokeBbox(smoothedPoints, brush, kind, logicalW, logicalH)
  if (!bbox) return
  const { minX, minY, boxW, boxH } = bbox

  const pxW = Math.max(1, Math.round(boxW * dpr))
  const pxH = Math.max(1, Math.round(boxH * dpr))
  const scratch = getStrokeScratchCanvas(pxW, pxH)
  const sCtx = scratch.getContext('2d')
  if (!sCtx) return

  const seed = hashSeed(stroke.id)
  const spacing = getDabSpacing(brush, kind)
  let dabIndex = 0

  sCtx.save()
  sCtx.setTransform(1, 0, 0, 1, 0, 0)
  sCtx.clearRect(0, 0, pxW, pxH)
  sCtx.setTransform(dpr, 0, 0, dpr, -minX * dpr, -minY * dpr)

  if (smoothedPoints.length === 1) {
    stampScratchDab(sCtx, smoothedPoints[0], brush, kind, seed, dabIndex)
  } else {
    stampScratchDab(sCtx, smoothedPoints[0], brush, kind, seed, dabIndex++)
    for (let i = 1; i < smoothedPoints.length; i++) {
      const from = smoothedPoints[i - 1]
      const to = smoothedPoints[i]
      const dx = to.x - from.x
      const dy = to.y - from.y
      const distance = Math.hypot(dx, dy)
      const steps = Math.max(1, Math.ceil(distance / spacing))

      for (let step = 1; step <= steps; step++) {
        const t = step / steps
        stampScratchDab(
          sCtx,
          {
            x: from.x + dx * t,
            y: from.y + dy * t,
            pressure: from.pressure + (to.pressure - from.pressure) * t,
          },
          brush,
          kind,
          seed,
          dabIndex++,
        )
      }
    }
  }
  sCtx.restore()

  compositeScratchOntoContext(
    ctx,
    scratch,
    minX,
    minY,
    boxW,
    boxH,
    dpr,
    tool,
    brush,
    pxW,
    pxH,
    false,
  )
}

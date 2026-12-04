import type { BrushConfig, BrushKind, Stroke, StrokePoint } from '@/domain'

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

let sharpScratchCanvas: HTMLCanvasElement | null = null

function getSharpScratchCanvas(width: number, height: number): HTMLCanvasElement {
  if (!sharpScratchCanvas) {
    sharpScratchCanvas = document.createElement('canvas')
  }
  if (sharpScratchCanvas.width < width) sharpScratchCanvas.width = width
  if (sharpScratchCanvas.height < height) sharpScratchCanvas.height = height
  return sharpScratchCanvas
}

function renderSharpStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { points, brush } = stroke
  if (points.length === 0) return

  const dpr = ctx.getTransform().a || 1
  const logicalW = Math.max(1, Math.ceil(ctx.canvas.width / dpr))
  const logicalH = Math.max(1, Math.ceil(ctx.canvas.height / dpr))

  const radii = new Float32Array(points.length)
  let rawMinX = Infinity
  let rawMinY = Infinity
  let rawMaxX = -Infinity
  let rawMaxY = -Infinity
  let minR = Infinity
  let maxR = 0

  for (let i = 0; i < points.length; i++) {
    const pt = points[i]
    const r = Math.max(0.5, brush.size * effectivePressure(pt, brush))
    radii[i] = r
    if (r < minR) minR = r
    if (r > maxR) maxR = r
    if (pt.x < rawMinX) rawMinX = pt.x
    if (pt.y < rawMinY) rawMinY = pt.y
    if (pt.x > rawMaxX) rawMaxX = pt.x
    if (pt.y > rawMaxY) rawMaxY = pt.y
  }

  const pad = Math.ceil(maxR) + 2
  const minX = Math.max(0, Math.floor(rawMinX - pad))
  const minY = Math.max(0, Math.floor(rawMinY - pad))
  const maxX = Math.min(logicalW, Math.ceil(rawMaxX + pad))
  const maxY = Math.min(logicalH, Math.ceil(rawMaxY + pad))
  const boxW = maxX - minX
  const boxH = maxY - minY
  if (boxW <= 0 || boxH <= 0) return

  const scratch = getSharpScratchCanvas(boxW, boxH)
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
    // Variable pen pressure: smooth tangential capsules between consecutive points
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
  const targetAlpha = Math.round(clamp01(brush.opacity) * 255)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 128) {
      data[i] = cr
      data[i + 1] = cg
      data[i + 2] = cb
      data[i + 3] = targetAlpha
    } else {
      data[i + 3] = 0
    }
  }
  sCtx.putImageData(img, 0, 0)

  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(scratch, 0, 0, boxW, boxH, minX, minY, boxW, boxH)
  ctx.restore()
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

function effectivePressure(point: StrokePoint, brush: BrushConfig): number {
  return brush.pressureEnabled === false ? 0.5 : point.pressure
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
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, hexToRgba(color, opacity))
  gradient.addColorStop(innerStop, hexToRgba(color, opacity))
  gradient.addColorStop(1, hexToRgba(color, 0))

  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function stampDab(
  ctx: CanvasRenderingContext2D,
  point: StrokePoint,
  brush: BrushConfig,
  kind: BrushKind,
  seed: number,
  dabIndex: number,
) {
  const p = effectivePressure(point, brush)

  switch (kind) {
    case 'pixel': {
      const pxSize = Math.max(
        1,
        Math.round(brush.size * (brush.pressureEnabled === false ? 1 : 0.5 + p)),
      )
      const left = Math.floor(point.x - pxSize / 2)
      const top = Math.floor(point.y - pxSize / 2)
      ctx.fillStyle = hexToRgba(brush.color, brush.opacity)
      ctx.fillRect(left, top, pxSize, pxSize)
      return
    }

    case 'marker': {
      const rx = Math.max(brush.size * p, 0.5)
      const ry = Math.max(rx * 0.42, 0.5)
      ctx.save()
      ctx.translate(point.x, point.y)
      ctx.rotate(-0.44) // ~-25 deg chisel nib
      ctx.fillStyle = hexToRgba(brush.color, clamp01(brush.opacity * 0.35))
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      return
    }

    case 'sketch': {
      const baseRadius = Math.max(brush.size * p, 0.35)
      const subRadius = Math.max(baseRadius * 0.58, 0.35)
      const subAlpha = clamp01(brush.opacity * 0.55)
      for (let g = 0; g < 4; g++) {
        const angle = unitNoise(seed, dabIndex * 8 + g * 2) * Math.PI * 2
        const dist = unitNoise(seed, dabIndex * 8 + g * 2 + 1) * baseRadius * 0.45
        drawRadialDab(
          ctx,
          point.x + Math.cos(angle) * dist,
          point.y + Math.sin(angle) * dist,
          subRadius,
          brush.color,
          subAlpha,
          Math.max(brush.softness, 0.2),
        )
      }
      return
    }

    case 'ink': {
      const radius = Math.max(brush.size * (0.25 + p * 1.1), 0.35)
      drawRadialDab(
        ctx,
        point.x,
        point.y,
        radius,
        brush.color,
        brush.opacity,
        Math.min(brush.softness, 0.05),
      )
      return
    }

    case 'airbrush': {
      const radius = Math.max(brush.size * p, 0.5)
      drawRadialDab(
        ctx,
        point.x,
        point.y,
        radius,
        brush.color,
        clamp01(brush.opacity * 0.22),
        Math.max(brush.softness, 0.7),
      )
      return
    }

    case 'pen':
    default: {
      const radius = Math.max(brush.size * p, 0.25)
      drawRadialDab(
        ctx,
        point.x,
        point.y,
        radius,
        brush.color,
        brush.opacity,
        brush.softness,
      )
    }
  }
}

function getDabSpacing(brush: BrushConfig, kind: BrushKind): number {
  switch (kind) {
    case 'ink':
      return Math.max(brush.size * 0.14, 0.4)
    case 'marker':
      return Math.max(brush.size * 0.16, 0.8)
    case 'airbrush':
      return Math.max(brush.size * 0.28, 1)
    case 'pixel':
      return Math.max(brush.size * 0.4, 1)
    case 'sketch':
      return Math.max(brush.size * 0.22, 0.5)
    case 'pen':
    default:
      return Math.max(brush.size * 0.22, 0.5)
  }
}

// Pure over a 2D context: interpolates between points and stamps deterministic
// dabs along the path for all 6 brush kinds and eraser.
export function renderStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { points, brush, tool } = stroke
  if (points.length === 0) return

  const kind: BrushKind = tool === 'eraser' ? 'pen' : (brush.kind ?? 'pen')
  if (kind === 'sharp') {
    renderSharpStroke(ctx, stroke)
    return
  }
  const seed = hashSeed(stroke.id)
  const spacing = getDabSpacing(brush, kind)
  let dabIndex = 0

  ctx.save()
  ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'

  if (points.length === 1) {
    stampDab(ctx, points[0], brush, kind, seed, dabIndex)
  } else {
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]
      const to = points[i]
      const dx = to.x - from.x
      const dy = to.y - from.y
      const distance = Math.hypot(dx, dy)
      const steps = Math.max(1, Math.ceil(distance / spacing))

      for (let step = 1; step <= steps; step++) {
        const t = step / steps
        stampDab(
          ctx,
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

  ctx.restore()
}

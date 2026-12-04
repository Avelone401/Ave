import type { BrushConfig, BrushKind, Stroke, StrokePoint } from '@/domain'

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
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

    case 'sharp': {
      const radius = Math.max(0.5, brush.size * p)
      const dpr = ctx.getTransform().a || 1
      const snap = (v: number) => Math.round(v * dpr) / dpr
      ctx.fillStyle = hexToRgba(brush.color, brush.opacity)
      if (radius <= 0.6) {
        const x0 = snap(Math.floor(point.x))
        const y0 = snap(Math.floor(point.y))
        const x1 = snap(Math.floor(point.x) + 1)
        const y1 = snap(Math.floor(point.y) + 1)
        ctx.fillRect(x0, y0, Math.max(1 / dpr, x1 - x0), Math.max(1 / dpr, y1 - y0))
        return
      }
      const cx = Math.round(point.x)
      const cy = Math.round(point.y)
      const rInt = Math.floor(radius)
      const rSq = radius * radius
      for (let dy = -rInt; dy <= rInt; dy++) {
        const span = Math.floor(Math.sqrt(Math.max(0, rSq - dy * dy)))
        const x0 = snap(cx - span)
        const x1 = snap(cx + span + 1)
        const y0 = snap(cy + dy)
        const y1 = snap(cy + dy + 1)
        ctx.fillRect(x0, y0, Math.max(1 / dpr, x1 - x0), Math.max(1 / dpr, y1 - y0))
      }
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
    case 'sharp':
      return Math.max(0.5, Math.min(brush.size * 0.15, 1.5))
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

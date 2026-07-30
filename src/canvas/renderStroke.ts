import type { BrushConfig, Stroke, StrokePoint } from '@/domain'

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function stampDab(ctx: CanvasRenderingContext2D, point: StrokePoint, brush: BrushConfig) {
  const radius = Math.max(brush.size * point.pressure, 0.25)
  const innerStop = clamp01(1 - brush.softness)

  const gradient = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius)
  gradient.addColorStop(0, hexToRgba(brush.color, brush.opacity))
  gradient.addColorStop(innerStop, hexToRgba(brush.color, brush.opacity))
  gradient.addColorStop(1, hexToRgba(brush.color, 0))

  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

function stampSegment(
  ctx: CanvasRenderingContext2D,
  from: StrokePoint,
  to: StrokePoint,
  brush: BrushConfig,
) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  const spacing = Math.max(brush.size * 0.25, 0.5)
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
    )
  }
}

// Pure over a 2D context: interpolates between points and stamps radial-gradient
// dabs along the path. Never uses lineTo — it can't express per-point pressure.
export function renderStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { points, brush, tool } = stroke
  if (points.length === 0) return

  ctx.save()
  ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'

  if (points.length === 1) {
    stampDab(ctx, points[0], brush)
  } else {
    for (let i = 1; i < points.length; i++) {
      stampSegment(ctx, points[i - 1], points[i], brush)
    }
  }

  ctx.restore()
}

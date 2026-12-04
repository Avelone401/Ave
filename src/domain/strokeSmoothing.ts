import type { StrokePoint } from './stroke'

/**
 * Smooths raw pointer trajectory using lazy-string EMA smoothing plus optional
 * Chaikin curve subdivision when stabilizer >= 0.25. Preserves start/end anchors.
 * Pure TypeScript (zero DOM/React/Tauri dependencies).
 */
export function smoothStrokePoints(
  points: readonly StrokePoint[],
  stabilizer: number,
): StrokePoint[] {
  const level = Math.max(0, Math.min(1, Number.isFinite(stabilizer) ? stabilizer : 0))
  if (level <= 0.01 || points.length < 3) {
    return points.slice()
  }

  // Forward lazy-string / exponential smoothing
  const alpha = 1 - Math.min(0.9, level * 0.86)
  const forward: StrokePoint[] = new Array(points.length)
  forward[0] = { ...points[0] }

  for (let i = 1; i < points.length; i++) {
    const prev = forward[i - 1]
    const cur = points[i]
    forward[i] = {
      x: prev.x + (cur.x - prev.x) * alpha,
      y: prev.y + (cur.y - prev.y) * alpha,
      pressure: prev.pressure + (cur.pressure - prev.pressure) * Math.max(alpha, 0.35),
    }
  }

  // Backward gentle pass + anchor endpoints so line terminates cleanly where pointer lifted
  const smoothed: StrokePoint[] = new Array(points.length)
  smoothed[points.length - 1] = { ...points[points.length - 1] }
  const backAlpha = Math.max(alpha, 0.45)
  for (let i = points.length - 2; i >= 1; i--) {
    const next = smoothed[i + 1]
    const cur = forward[i]
    smoothed[i] = {
      x: (cur.x + (next.x - cur.x) * (1 - backAlpha)) * 0.35 + cur.x * 0.65,
      y: (cur.y + (next.y - cur.y) * (1 - backAlpha)) * 0.35 + cur.y * 0.65,
      pressure: cur.pressure,
    }
  }
  smoothed[0] = { ...points[0] }

  if (level < 0.25 || smoothed.length < 4) {
    return smoothed
  }

  // Subtle Chaikin corner-cutting pass for silky Bezier-like curves
  const refined: StrokePoint[] = [smoothed[0]]
  for (let i = 0; i < smoothed.length - 1; i++) {
    const a = smoothed[i]
    const b = smoothed[i + 1]
    if (i > 0) {
      refined.push({
        x: a.x * 0.75 + b.x * 0.25,
        y: a.y * 0.75 + b.y * 0.25,
        pressure: a.pressure * 0.75 + b.pressure * 0.25,
      })
    }
    if (i < smoothed.length - 2) {
      refined.push({
        x: a.x * 0.25 + b.x * 0.75,
        y: a.y * 0.25 + b.y * 0.75,
        pressure: a.pressure * 0.25 + b.pressure * 0.75,
      })
    }
  }
  refined.push(smoothed[smoothed.length - 1])
  return refined
}

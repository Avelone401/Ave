import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  MAX_RECENT_COLORS,
  getTriangleVertices,
  hsvToHex,
  hsvToRgb,
  hueDegreesToAngleRad,
  pointToSvInTriangle,
  svToPointInTriangle,
} from '@/domain'
import { useDrawingStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './ColorPickerPanel.module.css'

const WHEEL_SIZE = 156
const CENTER = WHEEL_SIZE / 2
const OUTER_RADIUS = 74
const INNER_RADIUS = 58
const TRIANGLE_RADIUS = 54

type ColorPickerPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
}

type WheelDragMode = 'ring' | 'triangle' | null

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function disposeCanvas(canvas: HTMLCanvasElement | null) {
  if (!canvas) return
  canvas.width = 0
  canvas.height = 0
}

function buildHueRingCanvas(pixelSize: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = pixelSize
  canvas.height = pixelSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const image = ctx.createImageData(pixelSize, pixelSize)
  const data = image.data
  const step = WHEEL_SIZE / pixelSize
  const halfStep = step * 0.5
  const minR = INNER_RADIUS - halfStep
  const maxR = OUTER_RADIUS + halfStep

  for (let py = 0; py < pixelSize; py++) {
    const dy = (py + 0.5) * step - CENTER
    for (let px = 0; px < pixelSize; px++) {
      const dx = (px + 0.5) * step - CENTER
      const dist = Math.hypot(dx, dy)
      if (dist < minR || dist > maxR) continue

      const covInner = clamp01((dist - minR) / step)
      const covOuter = clamp01((maxR - dist) / step)
      const alpha = Math.round(covInner * covOuter * 255)
      if (alpha === 0) continue

      // Inline HSV(h, 100, 100) -> RGB for zero allocation at HiDPI resolutions
      const hue = (((Math.atan2(dy, dx) * 180) / Math.PI + 90) % 360 + 360) % 360
      const sector = hue / 60
      const f = sector - Math.floor(sector)
      const q = Math.round(255 * (1 - f))
      const t = Math.round(255 * f)
      let r = 0
      let g = 0
      let b = 0
      switch (Math.floor(sector) % 6) {
        case 0:
          r = 255
          g = t
          b = 0
          break
        case 1:
          r = q
          g = 255
          b = 0
          break
        case 2:
          r = 0
          g = 255
          b = t
          break
        case 3:
          r = 0
          g = q
          b = 255
          break
        case 4:
          r = t
          g = 0
          b = 255
          break
        case 5:
          r = 255
          g = 0
          b = q
          break
      }

      const idx = (py * pixelSize + px) * 4
      data[idx] = r
      data[idx + 1] = g
      data[idx + 2] = b
      data[idx + 3] = alpha
    }
  }

  ctx.putImageData(image, 0, 0)
  return canvas
}

function buildTriangleCanvas(hueDeg: number, pixelSize: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = pixelSize
  canvas.height = pixelSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const vertices = getTriangleVertices(CENTER, CENTER, TRIANGLE_RADIUS, hueDeg)
  const { hue, white, black } = vertices
  const invStep = pixelSize / WHEEL_SIZE
  const step = WHEEL_SIZE / pixelSize
  const halfStep = step * 0.5

  const minPxX = Math.max(0, Math.floor(Math.min(hue.x, white.x, black.x) * invStep) - 2)
  const maxPxX = Math.min(pixelSize - 1, Math.ceil(Math.max(hue.x, white.x, black.x) * invStep) + 2)
  const minPxY = Math.max(0, Math.floor(Math.min(hue.y, white.y, black.y) * invStep) - 2)
  const maxPxY = Math.min(pixelSize - 1, Math.ceil(Math.max(hue.y, white.y, black.y) * invStep) + 2)

  const image = ctx.createImageData(pixelSize, pixelSize)
  const data = image.data

  const v0x = white.x - hue.x
  const v0y = white.y - hue.y
  const v1x = black.x - hue.x
  const v1y = black.y - hue.y
  const denom = v0x * v1y - v1x * v0y
  const absDenom = Math.abs(denom)

  if (absDenom > 1e-6) {
    const lenAB = Math.max(1e-6, Math.hypot(white.x - hue.x, white.y - hue.y))
    const lenBC = Math.max(1e-6, Math.hypot(black.x - white.x, black.y - white.y))
    const lenCA = Math.max(1e-6, Math.hypot(hue.x - black.x, hue.y - black.y))

    for (let py = minPxY; py <= maxPxY; py++) {
      const ly = (py + 0.5) * step
      const v2y = ly - hue.y
      for (let px = minPxX; px <= maxPxX; px++) {
        const lx = (px + 0.5) * step
        const v2x = lx - hue.x
        const wB = (v2x * v1y - v1x * v2y) / denom
        const wC = (v0x * v2y - v2x * v0y) / denom
        const wA = 1 - wB - wC

        const dA = (wA * absDenom) / lenBC
        const dB = (wB * absDenom) / lenCA
        const dC = (wC * absDenom) / lenAB
        const dMin = Math.min(dA, dB, dC)
        if (dMin <= -halfStep) continue

        const cov = clamp01((dMin + halfStep) / step)
        const alpha = Math.round(cov * 255)
        if (alpha === 0) continue

        const cwA = Math.max(0, wA)
        const cwB = Math.max(0, wB)
        const sumAB = cwA + cwB
        const v = Math.min(100, Math.max(0, sumAB * 100))
        const s = sumAB <= 1e-6 ? 0 : Math.min(100, Math.max(0, (cwA / sumAB) * 100))
        const { r, g, b } = hsvToRgb({ h: hueDeg, s, v })

        const idx = (py * pixelSize + px) * 4
        data[idx] = r
        data[idx + 1] = g
        data[idx + 2] = b
        data[idx + 3] = alpha
      }
    }
  }

  ctx.putImageData(image, 0, 0)
  return canvas
}

/** Floating colour picker with Hue ring, SV triangle, Original/Current pair, palette, and HSV sliders. */
export function ColorPickerPanel({ containerRef }: ColorPickerPanelProps) {
  const currentColor = useDrawingStore((state) => state.currentColor)
  const originalColor = useDrawingStore((state) => state.originalColor)
  const recentColors = useDrawingStore((state) => state.recentColors)
  const pickColor = useDrawingStore((state) => state.pickColor)
  const pickColorHex = useDrawingStore((state) => state.pickColorHex)
  const setCurrentColorChannel = useDrawingStore((state) => state.setCurrentColorChannel)
  const resetCurrentToOriginal = useDrawingStore((state) => state.resetCurrentToOriginal)
  const recordRecentColor = useDrawingStore((state) => state.recordRecentColor)
  const panelMode = useWorkspaceStoreMode()

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ringCacheRef = useRef<{ size: number; canvas: HTMLCanvasElement } | null>(null)
  const triangleCacheRef = useRef<{
    hue: number
    size: number
    canvas: HTMLCanvasElement
  } | null>(null)
  const dragModeRef = useRef<WheelDragMode>(null)
  const dragPointerIdRef = useRef<number | null>(null)
  const [cssSize, setCssSize] = useState(196)

  const currentHex = hsvToHex(currentColor)
  const originalHex = hsvToHex(originalColor)

  useEffect(() => {
    if (panelMode !== 'normal') return
    const canvas = canvasRef.current
    if (!canvas) return
    const updateSize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width > 0) {
        const rounded = Math.round(rect.width)
        setCssSize((prev) => (Math.abs(prev - rounded) >= 2 ? rounded : prev))
      }
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [panelMode])

  useEffect(() => {
    return () => {
      disposeCanvas(ringCacheRef.current?.canvas ?? null)
      ringCacheRef.current = null
      disposeCanvas(triangleCacheRef.current?.canvas ?? null)
      triangleCacheRef.current = null
    }
  }, [])

  useEffect(() => {
    if (panelMode !== 'normal') return
    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = window.devicePixelRatio || 1
    const supersample = Math.max(dpr, 2)
    const backingSize = Math.min(768, Math.max(256, Math.round(cssSize * supersample)))
    if (canvas.width !== backingSize || canvas.height !== backingSize) {
      canvas.width = backingSize
      canvas.height = backingSize
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    if (!ringCacheRef.current || ringCacheRef.current.size !== backingSize) {
      disposeCanvas(ringCacheRef.current?.canvas ?? null)
      ringCacheRef.current = {
        size: backingSize,
        canvas: buildHueRingCanvas(backingSize),
      }
    }
    if (
      !triangleCacheRef.current ||
      triangleCacheRef.current.hue !== currentColor.h ||
      triangleCacheRef.current.size !== backingSize
    ) {
      disposeCanvas(triangleCacheRef.current?.canvas ?? null)
      triangleCacheRef.current = {
        hue: currentColor.h,
        size: backingSize,
        canvas: buildTriangleCanvas(currentColor.h, backingSize),
      }
    }

    const scale = backingSize / WHEEL_SIZE
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, backingSize, backingSize)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    ctx.drawImage(ringCacheRef.current.canvas, 0, 0, backingSize, backingSize)
    ctx.drawImage(triangleCacheRef.current.canvas, 0, 0, backingSize, backingSize)

    ctx.setTransform(scale, 0, 0, scale, 0, 0)

    const vertices = getTriangleVertices(CENTER, CENTER, TRIANGLE_RADIUS, currentColor.h)

    // Crisp outer ring, inner ring & SV triangle perimeter hairlines
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)'
    ctx.lineWidth = 0.75
    ctx.beginPath()
    ctx.arc(CENTER, CENTER, OUTER_RADIUS, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(CENTER, CENTER, INNER_RADIUS, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(vertices.hue.x, vertices.hue.y)
    ctx.lineTo(vertices.white.x, vertices.white.y)
    ctx.lineTo(vertices.black.x, vertices.black.y)
    ctx.closePath()
    ctx.stroke()

    const drawReticle = (rx: number, ry: number) => {
      ctx.beginPath()
      ctx.arc(rx, ry, 5.6, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)'
      ctx.lineWidth = 0.9
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(rx, ry, 4.6, 0, Math.PI * 2)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(rx, ry, 3.7, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
      ctx.lineWidth = 0.7
      ctx.stroke()
    }

    // Hue ring marker
    const hueAngle = hueDegreesToAngleRad(currentColor.h)
    const ringMid = (OUTER_RADIUS + INNER_RADIUS) / 2
    drawReticle(
      CENTER + ringMid * Math.cos(hueAngle),
      CENTER + ringMid * Math.sin(hueAngle),
    )

    // SV triangle marker
    const svPoint = svToPointInTriangle(currentColor.s, currentColor.v, vertices)
    drawReticle(svPoint.x, svPoint.y)

    ctx.restore()
  }, [currentColor.h, currentColor.s, currentColor.v, panelMode, cssSize])

  function getLocalPoint(clientX: number, clientY: number) {
    const rect = canvasRef.current!.getBoundingClientRect()
    const scaleX = rect.width > 0 ? WHEEL_SIZE / rect.width : 1
    const scaleY = rect.height > 0 ? WHEEL_SIZE / rect.height : 1
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    }
  }

  function applyRingPoint(x: number, y: number) {
    const angleDeg = (Math.atan2(y - CENTER, x - CENTER) * 180) / Math.PI + 90
    const normalized = ((Math.round(angleDeg) % 360) + 360) % 360
    const latest = useDrawingStore.getState().currentColor
    pickColor({ h: normalized, s: latest.s, v: latest.v })
  }

  function applyTrianglePoint(x: number, y: number) {
    const latest = useDrawingStore.getState().currentColor
    const vertices = getTriangleVertices(CENTER, CENTER, TRIANGLE_RADIUS, latest.h)
    const { s, v } = pointToSvInTriangle(x, y, vertices)
    pickColor({ h: latest.h, s, v })
  }

  function handleWheelPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return
    const { x, y } = getLocalPoint(event.clientX, event.clientY)
    const dist = Math.hypot(x - CENTER, y - CENTER)

    if (dist >= INNER_RADIUS - 2 && dist <= OUTER_RADIUS + 4) {
      dragModeRef.current = 'ring'
      dragPointerIdRef.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      applyRingPoint(x, y)
    } else if (dist < INNER_RADIUS - 2) {
      dragModeRef.current = 'triangle'
      dragPointerIdRef.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      applyTrianglePoint(x, y)
    }
  }

  function handleWheelPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (dragPointerIdRef.current !== event.pointerId || !dragModeRef.current) return
    const { x, y } = getLocalPoint(event.clientX, event.clientY)
    if (dragModeRef.current === 'ring') {
      applyRingPoint(x, y)
    } else {
      applyTrianglePoint(x, y)
    }
  }

  function handleWheelPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (dragPointerIdRef.current !== event.pointerId) return
    dragPointerIdRef.current = null
    dragModeRef.current = null
    recordRecentColor(hsvToHex(useDrawingStore.getState().currentColor))
  }

  function commitSliderColor() {
    recordRecentColor(hsvToHex(useDrawingStore.getState().currentColor))
  }

  const compactSwatch = (
    <div
      className={styles.compactSwatch}
      style={{ backgroundColor: currentHex }}
      title={`Güncel renk: ${currentHex}`}
      aria-label={`Güncel renk: ${currentHex}`}
    />
  )

  return (
    <FloatingPanel
      id="color"
      title="Renk"
      containerRef={containerRef}
      defaultAnchor="bottom-right"
      minWidth={214}
      maxWidth={320}
      smallContent={compactSwatch}
    >
      <div className={styles.content}>
        <canvas
          ref={canvasRef}
          className={styles.wheelCanvas}
          onPointerDown={handleWheelPointerDown}
          onPointerMove={handleWheelPointerMove}
          onPointerUp={handleWheelPointerUp}
          onPointerCancel={handleWheelPointerUp}
        />

        <div className={styles.swatchRow}>
          <div className={styles.swatchGroup}>
            <span className={styles.swatchLabel}>Güncel</span>
            <div
              className={styles.swatchBox}
              style={{ backgroundColor: currentHex }}
              data-testid="current-color-swatch"
              aria-label={`Güncel renk ${currentHex}`}
            />
          </div>

          <div className={styles.swatchGroup}>
            <span className={styles.swatchLabel}>Orijinal</span>
            <button
              type="button"
              className={styles.originalButton}
              style={{ backgroundColor: originalHex }}
              onClick={resetCurrentToOriginal}
              data-testid="original-color-swatch"
              aria-label={`Orijinal renge sıfırla (${originalHex})`}
              title={`Orijinal renge sıfırla (${originalHex})`}
            />
          </div>
        </div>

        <div
          className={styles.paletteRow}
          role="group"
          aria-label="Son kullanılan renkler"
          title="Son kullanılan renkler"
        >
          {Array.from({ length: MAX_RECENT_COLORS }, (_, slotIdx) => {
            const hex = recentColors[slotIdx]
            if (!hex) {
              return (
                <div
                  key={`empty-${slotIdx}`}
                  className={styles.paletteSlotEmpty}
                  aria-hidden="true"
                />
              )
            }
            const upperHex = hex.toUpperCase()
            return (
              <button
                key={hex}
                type="button"
                className={styles.paletteSwatch}
                style={{ backgroundColor: hex }}
                onClick={() => {
                  pickColorHex(hex)
                  recordRecentColor(hex)
                }}
                aria-label={`Son renk seç ${upperHex}`}
                title={upperHex}
              />
            )
          })}
        </div>

        <div className={styles.sliders}>
          <label className={styles.sliderRow}>
            <span className={styles.sliderHeader}>
              <span>Ton</span>
              <span className={styles.sliderValue}>{currentColor.h}°</span>
            </span>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={359}
              step={1}
              value={currentColor.h}
              aria-label="Ton"
              onChange={(event) =>
                setCurrentColorChannel('h', Number(event.target.value))
              }
              onPointerUp={commitSliderColor}
              onKeyUp={commitSliderColor}
              onBlur={commitSliderColor}
            />
          </label>

          <label className={styles.sliderRow}>
            <span className={styles.sliderHeader}>
              <span>Doygunluk</span>
              <span className={styles.sliderValue}>%{currentColor.s}</span>
            </span>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={100}
              step={1}
              value={currentColor.s}
              aria-label="Doygunluk"
              onChange={(event) =>
                setCurrentColorChannel('s', Number(event.target.value))
              }
              onPointerUp={commitSliderColor}
              onKeyUp={commitSliderColor}
              onBlur={commitSliderColor}
            />
          </label>

          <label className={styles.sliderRow}>
            <span className={styles.sliderHeader}>
              <span>Parlaklık</span>
              <span className={styles.sliderValue}>%{currentColor.v}</span>
            </span>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={100}
              step={1}
              value={currentColor.v}
              aria-label="Parlaklık"
              onChange={(event) =>
                setCurrentColorChannel('v', Number(event.target.value))
              }
              onPointerUp={commitSliderColor}
              onKeyUp={commitSliderColor}
              onBlur={commitSliderColor}
            />
          </label>
        </div>
      </div>
    </FloatingPanel>
  )
}

// Local helper so the canvas redraw effect knows when the panel returns from Hidden/Small.
import { useWorkspaceStore } from '@/state'
function useWorkspaceStoreMode() {
  return useWorkspaceStore((state) => state.panels.color.mode)
}

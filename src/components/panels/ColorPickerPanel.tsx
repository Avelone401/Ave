import { useEffect, useRef, type RefObject } from 'react'
import {
  FIXED_PALETTE_HEX,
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

function buildHueRingCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WHEEL_SIZE
  canvas.height = WHEEL_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const ringRadius = (OUTER_RADIUS + INNER_RADIUS) / 2
  const ringWidth = OUTER_RADIUS - INNER_RADIUS

  for (let deg = 0; deg < 360; deg++) {
    const start = hueDegreesToAngleRad(deg - 0.8)
    const end = hueDegreesToAngleRad(deg + 0.8)
    ctx.beginPath()
    ctx.arc(CENTER, CENTER, ringRadius, start, end)
    ctx.strokeStyle = hsvToHex({ h: deg, s: 100, v: 100 })
    ctx.lineWidth = ringWidth
    ctx.stroke()
  }

  return canvas
}

function buildTriangleCanvas(hueDeg: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WHEEL_SIZE
  canvas.height = WHEEL_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const vertices = getTriangleVertices(CENTER, CENTER, TRIANGLE_RADIUS, hueDeg)
  const { hue, white, black } = vertices

  const minX = Math.max(0, Math.floor(Math.min(hue.x, white.x, black.x)))
  const maxX = Math.min(WHEEL_SIZE - 1, Math.ceil(Math.max(hue.x, white.x, black.x)))
  const minY = Math.max(0, Math.floor(Math.min(hue.y, white.y, black.y)))
  const maxY = Math.min(WHEEL_SIZE - 1, Math.ceil(Math.max(hue.y, white.y, black.y)))

  const image = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE)
  const data = image.data

  const v0x = white.x - hue.x
  const v0y = white.y - hue.y
  const v1x = black.x - hue.x
  const v1y = black.y - hue.y
  const denom = v0x * v1y - v1x * v0y

  if (Math.abs(denom) > 1e-6) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const v2x = x + 0.5 - hue.x
        const v2y = y + 0.5 - hue.y
        const wB = (v2x * v1y - v1x * v2y) / denom
        const wC = (v0x * v2y - v2x * v0y) / denom
        const wA = 1 - wB - wC

        if (wA < -0.02 || wB < -0.02 || wC < -0.02) continue

        const cwA = Math.max(0, wA)
        const cwB = Math.max(0, wB)
        const sumAB = cwA + cwB
        const v = Math.min(100, Math.max(0, sumAB * 100))
        const s = sumAB <= 1e-6 ? 0 : Math.min(100, Math.max(0, (cwA / sumAB) * 100))
        const { r, g, b } = hsvToRgb({ h: hueDeg, s, v })

        const idx = (y * WHEEL_SIZE + x) * 4
        data[idx] = r
        data[idx + 1] = g
        data[idx + 2] = b
        data[idx + 3] = 255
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
  const pickColor = useDrawingStore((state) => state.pickColor)
  const pickColorHex = useDrawingStore((state) => state.pickColorHex)
  const setCurrentColorChannel = useDrawingStore((state) => state.setCurrentColorChannel)
  const resetCurrentToOriginal = useDrawingStore((state) => state.resetCurrentToOriginal)
  const panelMode = useWorkspaceStoreMode()

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ringCacheRef = useRef<HTMLCanvasElement | null>(null)
  const triangleCacheRef = useRef<{ hue: number; canvas: HTMLCanvasElement } | null>(null)
  const dragModeRef = useRef<WheelDragMode>(null)
  const dragPointerIdRef = useRef<number | null>(null)

  const currentHex = hsvToHex(currentColor)
  const originalHex = hsvToHex(originalColor)

  useEffect(() => {
    if (panelMode !== 'normal') return
    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = window.devicePixelRatio || 1
    const targetSize = WHEEL_SIZE * dpr
    if (canvas.width !== targetSize || canvas.height !== targetSize) {
      canvas.width = targetSize
      canvas.height = targetSize
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    if (!ringCacheRef.current) {
      ringCacheRef.current = buildHueRingCanvas()
    }
    if (!triangleCacheRef.current || triangleCacheRef.current.hue !== currentColor.h) {
      triangleCacheRef.current = {
        hue: currentColor.h,
        canvas: buildTriangleCanvas(currentColor.h),
      }
    }

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE)

    ctx.drawImage(ringCacheRef.current, 0, 0, WHEEL_SIZE, WHEEL_SIZE)

    const vertices = getTriangleVertices(CENTER, CENTER, TRIANGLE_RADIUS, currentColor.h)
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(vertices.hue.x, vertices.hue.y)
    ctx.lineTo(vertices.white.x, vertices.white.y)
    ctx.lineTo(vertices.black.x, vertices.black.y)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(triangleCacheRef.current.canvas, 0, 0, WHEEL_SIZE, WHEEL_SIZE)
    ctx.restore()

    // Crisp outer ring & triangle hairlines
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(CENTER, CENTER, OUTER_RADIUS, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(CENTER, CENTER, INNER_RADIUS, 0, Math.PI * 2)
    ctx.stroke()

    // Hue ring marker
    const hueAngle = hueDegreesToAngleRad(currentColor.h)
    const ringMid = (OUTER_RADIUS + INNER_RADIUS) / 2
    const hueX = CENTER + ringMid * Math.cos(hueAngle)
    const hueY = CENTER + ringMid * Math.sin(hueAngle)
    ctx.beginPath()
    ctx.arc(hueX, hueY, 5, 0, Math.PI * 2)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.strokeStyle = '#232323'
    ctx.lineWidth = 1
    ctx.stroke()

    // SV triangle marker
    const svPoint = svToPointInTriangle(currentColor.s, currentColor.v, vertices)
    ctx.beginPath()
    ctx.arc(svPoint.x, svPoint.y, 5, 0, Math.PI * 2)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.strokeStyle = '#232323'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.restore()
  }, [currentColor.h, currentColor.s, currentColor.v, panelMode])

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

        <div className={styles.paletteRow} aria-label="Sabit palet">
          {FIXED_PALETTE_HEX.map((hex) => (
            <button
              key={hex}
              type="button"
              className={styles.paletteSwatch}
              style={{ backgroundColor: hex }}
              onClick={() => pickColorHex(hex)}
              aria-label={`Renk seç ${hex}`}
              title={hex}
            />
          ))}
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

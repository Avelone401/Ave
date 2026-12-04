import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { CanvasSurfaceHandle, CapturedUpscaleTarget } from '@/canvas'
import {
  MAX_CANVAS_DIMENSION,
  computeDynamicLayerEstimate,
  computeUpscaledDimensions,
  findOpaqueBounds,
  upscaleRgba,
  type UpscaleAlgorithm,
  type UpscaleFactor,
} from '@/domain'
import { useDrawingStore } from '@/state'
import styles from './UpscaleModal.module.css'

type UpscaleModalProps = {
  open: boolean
  initialScope: 'document' | 'layer'
  canvasRef: RefObject<CanvasSurfaceHandle | null>
  onClose: () => void
}

const FACTORS: readonly UpscaleFactor[] = [2, 3, 4]

const ALGORITHMS: Array<{
  id: UpscaleAlgorithm
  label: string
  hint: string
}> = [
  {
    id: 'illustration',
    label: 'Çizim & İllüstrasyon (Lanczos-3)',
    hint: 'Temiz çizgi ve anime konturları için sıfır halo keskinleştirme',
  },
  {
    id: 'photo',
    label: 'Fotoğraf & Boyama (Bicubic)',
    hint: 'Yumuşak ton geçişleri ve doğal doku koruması',
  },
  {
    id: 'pixel',
    label: 'Piksel Sanatı (Scale2x)',
    hint: 'Palette sıfır renk karışımı ve köşe yumuşatma',
  },
]

const PREVIEW_CROP_SIZE = 120
const PREVIEW_BOX_SIZE = 360

function buildCropBuffer(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): { cropW: number; cropH: number; cropPixels: Uint8ClampedArray } {
  const bounds = findOpaqueBounds(pixels, width, height)
  const cropW = Math.min(width, PREVIEW_CROP_SIZE)
  const cropH = Math.min(height, PREVIEW_CROP_SIZE)

  const cx = bounds ? bounds.x + Math.floor(bounds.width / 2) : Math.floor(width / 2)
  const cy = bounds ? bounds.y + Math.floor(bounds.height / 2) : Math.floor(height / 2)
  const startX = Math.max(0, Math.min(width - cropW, cx - Math.floor(cropW / 2)))
  const startY = Math.max(0, Math.min(height - cropH, cy - Math.floor(cropH / 2)))

  const cropPixels = new Uint8ClampedArray(cropW * cropH * 4)
  for (let row = 0; row < cropH; row++) {
    const srcOff = ((startY + row) * width + startX) * 4
    cropPixels.set(pixels.subarray(srcOff, srcOff + cropW * 4), row * cropW * 4)
  }

  return { cropW, cropH, cropPixels }
}

/** Offline monochrome Upscale Studio modal (`2x / 3x / 4x`) with split-wipe live preview. */
export function UpscaleModal({
  open,
  initialScope,
  canvasRef,
  onClose,
}: UpscaleModalProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const bitDepth = useDrawingStore((state) => state.documentBitDepth)

  const [scope, setScope] = useState<'document' | 'layer'>(initialScope)
  const [factor, setFactor] = useState<UpscaleFactor>(2)
  const [algorithm, setAlgorithm] = useState<UpscaleAlgorithm>('illustration')
  const [sharpen, setSharpen] = useState(35)
  const [splitRatio, setSplitRatio] = useState(0.5)
  const [isDraggingSplit, setIsDraggingSplit] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [target, setTarget] = useState<CapturedUpscaleTarget | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setScope(initialScope)
    setErrorText(null)
    setIsApplying(false)
  }, [open, initialScope])

  useEffect(() => {
    if (!open) return
    const captured = canvasRef.current?.captureUpscaleTarget(scope) ?? null
    setTarget(captured)
    if (captured && scope === 'document') {
      const check = computeUpscaledDimensions(captured.width, captured.height, factor)
      if (check.exceedsLimit) {
        const fallback = FACTORS.find(
          (f) => !computeUpscaledDimensions(captured.width, captured.height, f).exceedsLimit,
        )
        if (fallback) setFactor(fallback)
      }
    }
  }, [open, scope, canvasRef])

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isApplying) {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, isApplying, onClose])

  const cropData = useMemo(() => {
    if (!target) return null
    return buildCropBuffer(target.pixels, target.width, target.height)
  }, [target])

  const upscaledCrop = useMemo(() => {
    if (!cropData) return null
    return upscaleRgba(
      cropData.cropPixels,
      cropData.cropW,
      cropData.cropH,
      factor,
      algorithm,
      sharpen / 100,
    )
  }, [cropData, factor, algorithm, sharpen])

  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!open || !canvas || !cropData || !upscaledCrop) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    const beforeCanvas = document.createElement('canvas')
    beforeCanvas.width = cropData.cropW
    beforeCanvas.height = cropData.cropH
    beforeCanvas
      .getContext('2d')
      ?.putImageData(
        new ImageData(new Uint8ClampedArray(cropData.cropPixels), cropData.cropW, cropData.cropH),
        0,
        0,
      )

    const afterCanvas = document.createElement('canvas')
    afterCanvas.width = upscaledCrop.width
    afterCanvas.height = upscaledCrop.height
    afterCanvas
      .getContext('2d')
      ?.putImageData(
        new ImageData(
          new Uint8ClampedArray(upscaledCrop.pixels),
          upscaledCrop.width,
          upscaledCrop.height,
        ),
        0,
        0,
      )

    const splitX = Math.round(w * splitRatio)

    // Left: Nearest-neighbor original preview ("Öncesi")
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, splitX, h)
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(beforeCanvas, 0, 0, w, h)
    ctx.restore()

    // Right: Live upscaled result ("Sonrası")
    ctx.save()
    ctx.beginPath()
    ctx.rect(splitX, 0, w - splitX, h)
    ctx.clip()
    ctx.imageSmoothingEnabled = algorithm !== 'pixel'
    ctx.drawImage(afterCanvas, 0, 0, w, h)
    ctx.restore()

    beforeCanvas.width = 0
    beforeCanvas.height = 0
    afterCanvas.width = 0
    afterCanvas.height = 0
  }, [open, cropData, upscaledCrop, splitRatio, algorithm])

  if (!open) return null

  const docCheck = target
    ? computeUpscaledDimensions(target.width, target.height, factor)
    : { width: 0, height: 0, exceedsLimit: false }

  const targetDims =
    scope === 'document'
      ? docCheck
      : target
        ? { width: target.width, height: target.height, exceedsLimit: false }
        : { width: 0, height: 0, exceedsLimit: false }

  const memoryEstimate = target
    ? computeDynamicLayerEstimate(
        Math.min(MAX_CANVAS_DIMENSION, Math.max(64, targetDims.width)),
        Math.min(MAX_CANVAS_DIMENSION, Math.max(64, targetDims.height)),
        bitDepth,
      )
    : null

  const layerHasContent =
    scope === 'layer' && target
      ? Boolean(findOpaqueBounds(target.pixels, target.width, target.height))
      : true

  const canApply =
    Boolean(target) &&
    !isApplying &&
    !(scope === 'document' && docCheck.exceedsLimit) &&
    !(scope === 'layer' && (target?.locked || !layerHasContent))

  function updateSplitFromPointer(clientX: number, rect: DOMRect) {
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    setSplitRatio(ratio)
  }

  async function handleApply() {
    if (!canApply) return
    setIsApplying(true)
    setErrorText(null)
    try {
      const ok = await canvasRef.current?.applyUpscale({
        scope,
        factor,
        algorithm,
        sharpen: sharpen / 100,
      })
      if (!ok) {
        setErrorText(
          scope === 'layer'
            ? 'Aktif katmanda büyütülecek içerik bulunamadı veya katman kilitli.'
            : `Hedef boyut ${MAX_CANVAS_DIMENSION} px sınırını aşıyor.`,
        )
        setIsApplying(false)
        return
      }
      onClose()
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Büyütme uygulanamadı.')
      setIsApplying(false)
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !isApplying) onClose()
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Görüntü Büyüt (Upscale)"
      >
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <span className={styles.title}>Çevrimdışı Upscale Stüdyosu</span>
            <span className={styles.badge}>Yerleşik</span>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            disabled={isApplying}
            onClick={onClose}
            aria-label="Kapat"
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.previewPane}>
            <div
              className={`${styles.previewFrame} ${
                scope === 'layer' ? styles.checkerBg : styles.whiteBg
              }`}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId)
                setIsDraggingSplit(true)
                updateSplitFromPointer(
                  event.clientX,
                  event.currentTarget.getBoundingClientRect(),
                )
              }}
              onPointerMove={(event) => {
                if (!isDraggingSplit) return
                updateSplitFromPointer(
                  event.clientX,
                  event.currentTarget.getBoundingClientRect(),
                )
              }}
              onPointerUp={() => setIsDraggingSplit(false)}
              onPointerCancel={() => setIsDraggingSplit(false)}
            >
              <canvas
                ref={previewCanvasRef}
                width={PREVIEW_BOX_SIZE}
                height={PREVIEW_BOX_SIZE}
                className={styles.previewCanvas}
              />

              <div
                className={styles.splitLine}
                style={{ left: `${Math.round(splitRatio * 100)}%` }}
                aria-hidden="true"
              >
                <span className={styles.splitHandle} />
              </div>

              <span className={`${styles.cornerTag} ${styles.cornerLeft}`}>Öncesi</span>
              <span className={`${styles.cornerTag} ${styles.cornerRight}`}>
                Sonrası ({factor}x)
              </span>
            </div>

            <p className={styles.previewHint}>
              Karşılaştırmak için önizleme çizgisini sağa/sola sürükleyin.
            </p>
          </div>

          <aside className={styles.sidebar}>
            <div className={styles.section}>
              <span className={styles.sectionTitle}>Hedef</span>
              <div className={styles.segmented} role="group" aria-label="Büyütme hedefi">
                <button
                  type="button"
                  className={`${styles.segButton} ${scope === 'document' ? styles.selected : ''}`}
                  aria-pressed={scope === 'document'}
                  onClick={() => setScope('document')}
                >
                  Tüm Belge
                </button>
                <button
                  type="button"
                  className={`${styles.segButton} ${scope === 'layer' ? styles.selected : ''}`}
                  aria-pressed={scope === 'layer'}
                  onClick={() => setScope('layer')}
                >
                  Aktif Katman
                </button>
              </div>
              {scope === 'layer' && target && (
                <span className={styles.metaLine}>Katman: {target.layerName}</span>
              )}
            </div>

            <div className={styles.section}>
              <span className={styles.sectionTitle}>Büyütme Oranı</span>
              <div className={styles.factorRow} role="group" aria-label="Büyütme oranı">
                {FACTORS.map((f) => {
                  const check = target
                    ? computeUpscaledDimensions(target.width, target.height, f)
                    : { exceedsLimit: false }
                  const disabled = scope === 'document' && check.exceedsLimit
                  return (
                    <button
                      key={f}
                      type="button"
                      className={`${styles.segButton} ${factor === f ? styles.selected : ''}`}
                      disabled={disabled}
                      aria-pressed={factor === f}
                      title={
                        disabled
                          ? `${MAX_CANVAS_DIMENSION} px belge sınırını aşıyor`
                          : `${f}x büyüt`
                      }
                      onClick={() => setFactor(f)}
                    >
                      {f}x
                    </button>
                  )
                })}
              </div>
            </div>

            <div className={styles.section}>
              <span className={styles.sectionTitle}>Algoritma</span>
              <div className={styles.algoList} role="radiogroup" aria-label="Upscale algoritması">
                {ALGORITHMS.map((algo) => (
                  <button
                    key={algo.id}
                    type="button"
                    role="radio"
                    aria-checked={algorithm === algo.id}
                    className={`${styles.algoButton} ${
                      algorithm === algo.id ? styles.selected : ''
                    }`}
                    onClick={() => setAlgorithm(algo.id)}
                  >
                    <span className={styles.algoTitle}>{algo.label}</span>
                    <span className={styles.algoHint}>{algo.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.section}>
              <div className={styles.sliderHeader}>
                <span className={styles.sectionTitle}>Keskinlik</span>
                <span className={styles.sliderValue}>
                  {algorithm === 'pixel' ? 'Kapalı' : `%${sharpen}`}
                </span>
              </div>
              <input
                type="range"
                className={styles.slider}
                min={0}
                max={100}
                step={5}
                value={sharpen}
                disabled={algorithm === 'pixel'}
                aria-label="Upscale keskinlik"
                onChange={(event) => setSharpen(Number(event.target.value))}
              />
            </div>

            {target && (
              <div className={styles.infoCard}>
                <div className={styles.infoRow}>
                  <span>Mevcut</span>
                  <strong>
                    {target.width} × {target.height} px
                  </strong>
                </div>
                <div className={styles.infoRow}>
                  <span>Hedef</span>
                  <strong>
                    {scope === 'document'
                      ? `${docCheck.width} × ${docCheck.height} px`
                      : `${factor}x Katman İçeriği`}
                  </strong>
                </div>
                {memoryEstimate && (
                  <div className={styles.infoRow}>
                    <span>Bellek (3 GB)</span>
                    <span>
                      ~{memoryEstimate.perLayerMb.toFixed(1)} MB / katman · maks{' '}
                      {memoryEstimate.maxLayers}
                    </span>
                  </div>
                )}
              </div>
            )}

            {scope === 'layer' && target?.locked && (
              <p className={styles.warning}>Aktif katman kilitli; önce kilidi açın.</p>
            )}
            {scope === 'layer' && target && !target.locked && !layerHasContent && (
              <p className={styles.warning}>Aktif katman boş; büyütülecek piksel yok.</p>
            )}
            {scope === 'document' && docCheck.exceedsLimit && (
              <p className={styles.warning}>
                Hedef boyut maksimum {MAX_CANVAS_DIMENSION} px sınırını aşıyor.
              </p>
            )}
            {errorText && <p className={styles.warning}>{errorText}</p>}
          </aside>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.cancelButton}
            disabled={isApplying}
            onClick={onClose}
          >
            İptal
          </button>
          <button
            type="button"
            className={styles.applyButton}
            disabled={!canApply}
            onClick={() => {
              void handleApply()
            }}
          >
            {isApplying ? 'Büyütülüyor...' : 'Büyütmeyi Uygula'}
          </button>
        </footer>
      </div>
    </div>
  )
}

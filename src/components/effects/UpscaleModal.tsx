import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  getAiUpscalerBackend,
  upscaleRgbaAi,
  type AiUpscaleModel,
  type CanvasSurfaceHandle,
  type CapturedUpscaleTarget,
} from '@/canvas'
import {
  MAX_CANVAS_DIMENSION,
  computeDynamicLayerEstimate,
  computeUpscaledDimensions,
  findOpaqueBounds,
  isAiUpscaleAlgorithm,
  upscaleRgba,
  type UpscaleAlgorithm,
  type UpscaleFactor,
  type UpscaleResult,
} from '@/domain'
import { useDrawingStore } from '@/state'
import styles from './UpscaleModal.module.css'

type UpscaleModalProps = {
  open: boolean
  initialScope: 'document' | 'layer'
  canvasRef: RefObject<CanvasSurfaceHandle | null>
  onClose: () => void
}

type FastAlgorithm = 'illustration' | 'photo' | 'pixel'
type EngineTab = 'fast' | 'ai'

const FACTORS: readonly UpscaleFactor[] = [2, 3, 4]

const FAST_ALGORITHMS: Array<{
  id: FastAlgorithm
  label: string
  hint: string
}> = [
  {
    id: 'illustration',
    label: 'Çizim & Anime (Anime4K + FSR)',
    hint: 'Çizgi inceltme, JPEG temizleme ve adaptif netlik',
  },
  {
    id: 'photo',
    label: 'Fotoğraf & Boyama (IBP + FSR)',
    hint: 'Geri projeksiyon ve doğal mikro-detay kazanımı',
  },
  {
    id: 'pixel',
    label: 'Piksel Sanatı (Scale2x)',
    hint: 'Palette sıfır renk karışımı ve köşe yumuşatma',
  },
]

const AI_ALGORITHMS: Array<{
  id: AiUpscaleModel
  label: string
  hint: string
}> = [
  {
    id: 'ai-anime',
    label: 'Real-ESRGAN Anime v3 (AI)',
    hint: 'Çizim ve anime için gerçek AI süper çözünürlük (~2.4 MB)',
  },
  {
    id: 'ai-photo',
    label: 'Real-ESRGAN Fotoğraf v3 (AI)',
    hint: 'Fotoğraf ve boyama için gerçek AI detay üretimi (~4.6 MB)',
  },
]

const PREVIEW_CROP_FAST = 120
const PREVIEW_CROP_AI = 96
const PREVIEW_BOX_SIZE = 360

function buildCropBuffer(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  cropSide: number,
): { cropW: number; cropH: number; cropPixels: Uint8ClampedArray } {
  const bounds = findOpaqueBounds(pixels, width, height)
  const cropW = Math.min(width, cropSide)
  const cropH = Math.min(height, cropSide)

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

/** Dual-engine offline Upscale Studio modal (`Hızlı Anime4K/FSR` & `Real-ESRGAN AI`). */
export function UpscaleModal({
  open,
  initialScope,
  canvasRef,
  onClose,
}: UpscaleModalProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const applyAbortRef = useRef<AbortController | null>(null)
  const bitDepth = useDrawingStore((state) => state.documentBitDepth)

  const [scope, setScope] = useState<'document' | 'layer'>(initialScope)
  const [factor, setFactor] = useState<UpscaleFactor>(2)
  const [engineTab, setEngineTab] = useState<EngineTab>('fast')
  const [fastAlgo, setFastAlgo] = useState<FastAlgorithm>('illustration')
  const [aiAlgo, setAiAlgo] = useState<AiUpscaleModel>('ai-anime')
  const [sharpen, setSharpen] = useState(55)
  const [denoise, setDenoise] = useState(25)
  const [splitRatio, setSplitRatio] = useState(0.5)
  const [isDraggingSplit, setIsDraggingSplit] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [applyProgress, setApplyProgress] = useState(0)
  const [target, setTarget] = useState<CapturedUpscaleTarget | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)

  const [aiPreviewResult, setAiPreviewResult] = useState<UpscaleResult | null>(null)
  const [aiPreviewLoading, setAiPreviewLoading] = useState(false)
  const [aiBackendLabel, setAiBackendLabel] = useState<string>('Yerel AI')

  const algorithm: UpscaleAlgorithm = engineTab === 'ai' ? aiAlgo : fastAlgo

  useEffect(() => {
    if (!open) return
    setScope(initialScope)
    setErrorText(null)
    setIsApplying(false)
    setApplyProgress(0)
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
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (isApplying) {
          applyAbortRef.current?.abort()
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, isApplying, onClose])

  const cropData = useMemo(() => {
    if (!target) return null
    const cropSize = engineTab === 'ai' ? PREVIEW_CROP_AI : PREVIEW_CROP_FAST
    return buildCropBuffer(target.pixels, target.width, target.height, cropSize)
  }, [target, engineTab])

  const fastCrop = useMemo(() => {
    if (!cropData || engineTab !== 'fast') return null
    return upscaleRgba(
      cropData.cropPixels,
      cropData.cropW,
      cropData.cropH,
      factor,
      fastAlgo,
      sharpen / 100,
      denoise / 100,
    )
  }, [cropData, engineTab, factor, fastAlgo, sharpen, denoise])

  useEffect(() => {
    const b = getAiUpscalerBackend(aiAlgo)
    setAiBackendLabel(b === 'webgpu' ? 'WebGPU' : b === 'wasm' ? 'WASM' : 'Yerel AI')
  }, [aiAlgo])

  useEffect(() => {
    if (!open || !cropData || engineTab !== 'ai') {
      setAiPreviewResult(null)
      setAiPreviewLoading(false)
      return
    }

    const controller = new AbortController()
    setAiPreviewLoading(true)
    setErrorText(null)

    void upscaleRgbaAi(cropData.cropPixels, cropData.cropW, cropData.cropH, factor, aiAlgo, {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return
        setAiPreviewResult(res)
        const b = getAiUpscalerBackend(aiAlgo)
        if (b) setAiBackendLabel(b === 'webgpu' ? 'WebGPU' : 'WASM')
        setAiPreviewLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setAiPreviewLoading(false)
        setErrorText(err instanceof Error ? err.message : 'AI önizleme çalıştırılamadı.')
      })

    return () => controller.abort()
  }, [open, cropData, engineTab, factor, aiAlgo])

  const previewResult = engineTab === 'ai' ? aiPreviewResult : fastCrop

  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!open || !canvas || !cropData) return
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

    const splitX = Math.round(w * splitRatio)

    // Left: Nearest-neighbor original preview ("Öncesi")
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, previewResult ? splitX : w, h)
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(beforeCanvas, 0, 0, w, h)
    ctx.restore()

    if (previewResult) {
      const afterCanvas = document.createElement('canvas')
      afterCanvas.width = previewResult.width
      afterCanvas.height = previewResult.height
      afterCanvas
        .getContext('2d')
        ?.putImageData(
          new ImageData(
            new Uint8ClampedArray(previewResult.pixels),
            previewResult.width,
            previewResult.height,
          ),
          0,
          0,
        )

      // Right: Live upscaled result ("Sonrası")
      ctx.save()
      ctx.beginPath()
      ctx.rect(splitX, 0, w - splitX, h)
      ctx.clip()
      ctx.imageSmoothingEnabled = algorithm !== 'pixel'
      ctx.drawImage(afterCanvas, 0, 0, w, h)
      ctx.restore()

      afterCanvas.width = 0
      afterCanvas.height = 0
    }

    beforeCanvas.width = 0
    beforeCanvas.height = 0
  }, [open, cropData, previewResult, splitRatio, algorithm])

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
    const controller = new AbortController()
    applyAbortRef.current = controller
    setIsApplying(true)
    setApplyProgress(0)
    setErrorText(null)
    try {
      const ok = await canvasRef.current?.applyUpscale({
        scope,
        factor,
        algorithm,
        sharpen: sharpen / 100,
        denoise: denoise / 100,
        onProgress: (pct) => setApplyProgress(pct),
        signal: controller.signal,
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
      if (err instanceof DOMException && err.name === 'AbortError') {
        setIsApplying(false)
        setApplyProgress(0)
        return
      }
      setErrorText(err instanceof Error ? err.message : 'Büyütme uygulanamadı.')
      setIsApplying(false)
    } finally {
      if (applyAbortRef.current === controller) {
        applyAbortRef.current = null
      }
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
            <span className={styles.badge}>
              {engineTab === 'ai' ? aiBackendLabel : 'Yerleşik'}
            </span>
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

              {aiPreviewLoading && (
                <span className={styles.aiStatusPill} data-testid="ai-preview-status">
                  AI önizleme hazırlanıyor...
                </span>
              )}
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
                  disabled={isApplying}
                  onClick={() => setScope('document')}
                >
                  Tüm Belge
                </button>
                <button
                  type="button"
                  className={`${styles.segButton} ${scope === 'layer' ? styles.selected : ''}`}
                  aria-pressed={scope === 'layer'}
                  disabled={isApplying}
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
                  const disabled = isApplying || (scope === 'document' && check.exceedsLimit)
                  return (
                    <button
                      key={f}
                      type="button"
                      className={`${styles.segButton} ${factor === f ? styles.selected : ''}`}
                      disabled={disabled}
                      aria-pressed={factor === f}
                      title={
                        scope === 'document' && check.exceedsLimit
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
              <span className={styles.sectionTitle}>Motor</span>
              <div className={styles.segmented} role="tablist" aria-label="Upscale motoru">
                <button
                  type="button"
                  role="tab"
                  aria-selected={engineTab === 'fast'}
                  className={`${styles.segButton} ${engineTab === 'fast' ? styles.selected : ''}`}
                  disabled={isApplying}
                  onClick={() => setEngineTab('fast')}
                >
                  Hızlı (Anime4K/FSR)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={engineTab === 'ai'}
                  className={`${styles.segButton} ${engineTab === 'ai' ? styles.selected : ''}`}
                  disabled={isApplying}
                  onClick={() => setEngineTab('ai')}
                >
                  Yapay Zeka (AI)
                </button>
              </div>
            </div>

            <div className={styles.section}>
              <span className={styles.sectionTitle}>Algoritma</span>
              <div className={styles.algoList} role="radiogroup" aria-label="Upscale algoritması">
                {engineTab === 'fast'
                  ? FAST_ALGORITHMS.map((algo) => (
                      <button
                        key={algo.id}
                        type="button"
                        role="radio"
                        aria-checked={fastAlgo === algo.id}
                        disabled={isApplying}
                        className={`${styles.algoButton} ${
                          fastAlgo === algo.id ? styles.selected : ''
                        }`}
                        onClick={() => setFastAlgo(algo.id)}
                      >
                        <span className={styles.algoTitle}>{algo.label}</span>
                        <span className={styles.algoHint}>{algo.hint}</span>
                      </button>
                    ))
                  : AI_ALGORITHMS.map((algo) => (
                      <button
                        key={algo.id}
                        type="button"
                        role="radio"
                        aria-checked={aiAlgo === algo.id}
                        disabled={isApplying}
                        className={`${styles.algoButton} ${
                          aiAlgo === algo.id ? styles.selected : ''
                        }`}
                        onClick={() => setAiAlgo(algo.id)}
                      >
                        <span className={styles.algoTitle}>{algo.label}</span>
                        <span className={styles.algoHint}>{algo.hint}</span>
                      </button>
                    ))}
              </div>
            </div>

            {engineTab === 'fast' ? (
              <>
                <div className={styles.section}>
                  <div className={styles.sliderHeader}>
                    <span className={styles.sectionTitle}>Keskinlik</span>
                    <span className={styles.sliderValue}>
                      {fastAlgo === 'pixel' ? 'Kapalı' : `%${sharpen}`}
                    </span>
                  </div>
                  <input
                    type="range"
                    className={styles.slider}
                    min={0}
                    max={100}
                    step={5}
                    value={sharpen}
                    disabled={isApplying || fastAlgo === 'pixel'}
                    aria-label="Upscale keskinlik"
                    onChange={(event) => setSharpen(Number(event.target.value))}
                  />
                </div>

                <div className={styles.section}>
                  <div className={styles.sliderHeader}>
                    <span className={styles.sectionTitle}>Gürültü Temizle</span>
                    <span className={styles.sliderValue}>
                      {fastAlgo === 'pixel' ? 'Kapalı' : `%${denoise}`}
                    </span>
                  </div>
                  <input
                    type="range"
                    className={styles.slider}
                    min={0}
                    max={100}
                    step={5}
                    value={denoise}
                    disabled={isApplying || fastAlgo === 'pixel'}
                    aria-label="Gürültü temizleme"
                    onChange={(event) => setDenoise(Number(event.target.value))}
                  />
                </div>
              </>
            ) : (
              <span className={styles.metaLine}>
                Yerel Real-ESRGAN ({aiBackendLabel}) — tamamen çevrimdışı çalışır.
              </span>
            )}

            {isApplying && isAiUpscaleAlgorithm(algorithm) && (
              <div className={styles.progressWrap} data-testid="ai-progress-bar">
                <div className={styles.infoRow}>
                  <span>AI işleniyor</span>
                  <strong>%{applyProgress}</strong>
                </div>
                <div className={styles.progressTrack}>
                  <div className={styles.progressFill} style={{ width: `${applyProgress}%` }} />
                </div>
              </div>
            )}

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
            onClick={() => {
              if (isApplying) {
                applyAbortRef.current?.abort()
              } else {
                onClose()
              }
            }}
          >
            {isApplying ? 'Durdur' : 'İptal'}
          </button>
          <button
            type="button"
            className={styles.applyButton}
            disabled={!canApply}
            onClick={() => {
              void handleApply()
            }}
          >
            {isApplying
              ? isAiUpscaleAlgorithm(algorithm)
                ? `Büyütülüyor %${applyProgress}...`
                : 'Büyütülüyor...'
              : 'Büyütmeyi Uygula'}
          </button>
        </footer>
      </div>
    </div>
  )
}

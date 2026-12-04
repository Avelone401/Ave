import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  EffectPreviewEngine,
  type CanvasSurfaceHandle,
} from '@/canvas'
import {
  ALL_EFFECTS,
  EFFECT_CATEGORIES,
  FEATURED_CATEGORY_ID,
  GMIC_BANK_VERSION,
  GMIC_FILTER_COUNT,
  findEffectById,
  getDefaultEffectParams,
  searchEffects,
  type EffectDefinition,
  type EffectParamDef,
  type EffectParamValues,
  type LastAppliedEffect,
} from '@/domain'
import { getGmicEngineStatus } from '@/platform/files'
import styles from './EffectsStudioModal.module.css'

type ViewMode = 'split' | 'after' | 'before'
type ZoomMode = 'fit' | '100' | '200'

type EffectsStudioModalProps = {
  open: boolean
  initialEffectId?: string | null
  initialCategory?: string | null
  canvasRef: RefObject<CanvasSurfaceHandle | null>
  onClose: () => void
  onApplied: (last: LastAppliedEffect) => void
}

function makeOffscreenBitmapCanvas(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, width)
  c.height = Math.max(1, height)
  const ctx = c.getContext('2d')
  if (ctx && width > 0 && height > 0) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
  }
  return c
}

/** Monochrome G'MIC + local effects studio with interactive split-wipe preview engine. */
export function EffectsStudioModal({
  open,
  initialEffectId,
  initialCategory,
  canvasRef,
  onClose,
  onApplied,
}: EffectsStudioModalProps) {
  const [gmicAvailable, setGmicAvailable] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState(FEATURED_CATEGORY_ID)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedEffectId, setSelectedEffectId] = useState('local:gaussian-blur')
  const [paramValues, setParamValues] = useState<EffectParamValues>({})
  const [mix, setMix] = useState(1)
  const [viewMode, setViewMode] = useState<ViewMode>('split')
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit')
  const [splitPos, setSplitPos] = useState(50)
  const [liveCanvasPreview, setLiveCanvasPreview] = useState(true)
  const [isRendering, setIsRendering] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [renderInfo, setRenderInfo] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [targetMeta, setTargetMeta] = useState<{
    layerId: string
    layerName: string
    locked: boolean
    hasSelection: boolean
    proxyWidth: number
    proxyHeight: number
  } | null>(null)

  const engineRef = useRef<EffectPreviewEngine | null>(null)
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewBoxRef = useRef<HTMLDivElement | null>(null)
  const previewViewportRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const debounceTimerRef = useRef<number | null>(null)
  const requestSeqRef = useRef(0)
  const [renderVersion, setRenderVersion] = useState(0)
  const [viewportSize, setViewportSize] = useState({ width: 420, height: 420 })

  const activeEffect: EffectDefinition = useMemo(() => {
    return findEffectById(selectedEffectId) ?? ALL_EFFECTS[0]
  }, [selectedEffectId])

  const filteredEffects = useMemo(
    () => searchEffects(ALL_EFFECTS, searchQuery, selectedCategory),
    [searchQuery, selectedCategory],
  )

  // Track viewport size for crisp Fit zoom scaling
  useEffect(() => {
    if (!open) return
    const el = previewViewportRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({
          width: Math.max(120, Math.floor(rect.width - 24)),
          height: Math.max(120, Math.floor(rect.height - 24)),
        })
      }
    }
    updateSize()
    const obs = new ResizeObserver(updateSize)
    obs.observe(el)
    return () => obs.disconnect()
  }, [open])

  // Initialize studio target & preview engine on open; clean up on close
  useEffect(() => {
    if (!open) return

    const captured = canvasRef.current?.captureEffectTarget() ?? null
    if (!captured) {
      setErrorMessage('Etkin katman okunamadı.')
      return
    }

    const engine = new EffectPreviewEngine(captured)
    engineRef.current = engine
    beforeCanvasRef.current = makeOffscreenBitmapCanvas(
      engine.proxyOriginalPixels,
      engine.proxyWidth,
      engine.proxyHeight,
    )
    afterCanvasRef.current = makeOffscreenBitmapCanvas(
      engine.proxyOriginalPixels,
      engine.proxyWidth,
      engine.proxyHeight,
    )

    setTargetMeta({
      layerId: captured.layerId,
      layerName: captured.layerName,
      locked: captured.locked,
      hasSelection: Boolean(captured.selectionMask),
      proxyWidth: engine.proxyWidth,
      proxyHeight: engine.proxyHeight,
    })

    const initialCat = initialCategory || FEATURED_CATEGORY_ID
    setSelectedCategory(initialCat)
    setSearchQuery('')
    const requestedEffect = initialEffectId ? findEffectById(initialEffectId) : undefined
    const fallbackInCat =
      ALL_EFFECTS.find((e) => e.categoryId === initialCat) ?? ALL_EFFECTS[0]
    const picked = requestedEffect ?? fallbackInCat
    setSelectedEffectId(picked.id)
    setParamValues(getDefaultEffectParams(picked))
    setMix(1)
    setErrorMessage(
      captured.locked ? 'Aktif katman kilitli — uygulamak için katman kilidini açın.' : null,
    )
    setRenderVersion((v) => v + 1)

    let cancelled = false
    void getGmicEngineStatus().then((status) => {
      if (!cancelled) setGmicAvailable(status.available)
    })

    const canvasHandle = canvasRef.current
    return () => {
      cancelled = true
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      abortRef.current?.abort()
      abortRef.current = null
      engine.dispose()
      engineRef.current = null
      if (beforeCanvasRef.current) {
        beforeCanvasRef.current.width = 0
        beforeCanvasRef.current.height = 0
        beforeCanvasRef.current = null
      }
      if (afterCanvasRef.current) {
        afterCanvasRef.current.width = 0
        afterCanvasRef.current.height = 0
        afterCanvasRef.current = null
      }
      canvasHandle?.setEffectPreview(null)
    }
  }, [open, initialEffectId, initialCategory, canvasRef])

  // Select a new effect from the catalog
  const handleSelectEffect = useCallback((effect: EffectDefinition) => {
    setSelectedEffectId(effect.id)
    setParamValues(getDefaultEffectParams(effect))
    setMix(1)
    setErrorMessage(null)
  }, [])

  // Run preview calculation (immediate for local / cached; 80ms debounced for G'MIC)
  useEffect(() => {
    if (!open || !engineRef.current) return
    const engine = engineRef.current

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    abortRef.current?.abort()

    const seq = ++requestSeqRef.current
    const controller = new AbortController()
    abortRef.current = controller

    const run = async () => {
      setIsRendering(true)
      try {
        const res = await engine.renderPreview(
          activeEffect,
          paramValues,
          mix,
          controller.signal,
        )
        if (controller.signal.aborted || seq !== requestSeqRef.current) return

        if (afterCanvasRef.current) {
          const ctx = afterCanvasRef.current.getContext('2d')
          if (ctx) {
            ctx.putImageData(
              new ImageData(new Uint8ClampedArray(res.filteredPixels), res.width, res.height),
              0,
              0,
            )
          }
        }
        setRenderInfo(
          res.fromCache
            ? `${res.durationMs.toFixed(0)} ms · Önbellek`
            : `${Math.round(res.durationMs)} ms · ${res.engineUsed === 'gmic' ? "G'MIC" : 'Anlık'}`,
        )
        setErrorMessage((prev) =>
          engine.target.locked ? prev : null,
        )
        setRenderVersion((v) => v + 1)

        if (liveCanvasPreview) {
          canvasRef.current?.setEffectPreview({
            layerId: engine.target.layerId,
            width: res.width,
            height: res.height,
            pixels: res.filteredPixels,
          })
        } else {
          canvasRef.current?.setEffectPreview(null)
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return
        if (seq !== requestSeqRef.current) return
        const msg = err instanceof Error ? err.message : String(err)
        if (msg === 'ABORTED') return
        setErrorMessage(`Ön izleme hatası: ${msg}`)
        setRenderInfo('Hata')
      } finally {
        if (seq === requestSeqRef.current) {
          setIsRendering(false)
        }
      }
    }

    const immediate =
      activeEffect.engine === 'local' || engine.hasCachedPreview(activeEffect, paramValues)
    if (immediate) {
      void run()
    } else {
      setIsRendering(true)
      debounceTimerRef.current = window.setTimeout(() => {
        void run()
      }, 80)
    }

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      controller.abort()
    }
  }, [
    open,
    activeEffect,
    paramValues,
    mix,
    liveCanvasPreview,
    canvasRef,
  ])

  // Clear or restore live main-canvas preview when liveCanvasPreview toggles off
  useEffect(() => {
    if (!open || !engineRef.current) return
    if (!liveCanvasPreview) {
      canvasRef.current?.setEffectPreview(null)
    }
  }, [open, liveCanvasPreview, canvasRef])

  // Repaint the center split/before/after preview canvas whenever buffers, viewMode, or splitPos change
  useEffect(() => {
    const canvas = previewCanvasRef.current
    const before = beforeCanvasRef.current
    const after = afterCanvasRef.current
    if (!canvas || !before || !after) return

    const w = before.width
    const h = before.height
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, w, h)

    if (viewMode === 'before') {
      ctx.drawImage(before, 0, 0)
      return
    }
    if (viewMode === 'after') {
      ctx.drawImage(after, 0, 0)
      return
    }

    // Split wipe: left = Öncesi, right = Sonrası
    const splitX = Math.round((splitPos / 100) * w)
    ctx.drawImage(before, 0, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(splitX, 0, Math.max(0, w - splitX), h)
    ctx.clip()
    ctx.drawImage(after, 0, 0)
    ctx.restore()
  }, [renderVersion, viewMode, splitPos])

  const handleResetParams = useCallback(() => {
    setParamValues(getDefaultEffectParams(activeEffect))
    setMix(1)
  }, [activeEffect])

  const handleApply = useCallback(async () => {
    const engine = engineRef.current
    if (!engine || !targetMeta || targetMeta.locked || isApplying) return

    setIsApplying(true)
    setErrorMessage(null)
    try {
      const fullPixels = await engine.renderFullResolution(activeEffect, paramValues, mix)
      canvasRef.current?.applyEffectResult(
        engine.target.layerId,
        engine.target.width,
        engine.target.height,
        fullPixels,
        engine.target.selectionMask,
        engine.target.pixels,
      )
      onApplied({
        effectId: activeEffect.id,
        params: { ...paramValues },
        mix,
      })
      onClose()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErrorMessage(`Efekt uygulanamadı: ${msg}`)
    } finally {
      setIsApplying(false)
    }
  }, [activeEffect, paramValues, mix, targetMeta, isApplying, canvasRef, onApplied, onClose])

  // Escape & Enter shortcuts inside modal
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key === 'Enter') {
        const t = event.target as HTMLElement | null
        if (
          t &&
          (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
        ) {
          if (t instanceof HTMLInputElement && t.type !== 'range') return
        }
        event.preventDefault()
        event.stopPropagation()
        void handleApply()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose, handleApply])

  if (!open) return null

  const proxyW = targetMeta?.proxyWidth ?? 512
  const proxyH = targetMeta?.proxyHeight ?? 512
  const displayScale =
    zoomMode === '200'
      ? 2
      : zoomMode === '100'
        ? 1
        : Math.min(viewportSize.width / proxyW, viewportSize.height / proxyH)
  const displayW = Math.max(48, Math.round(proxyW * displayScale))
  const displayH = Math.max(48, Math.round(proxyH * displayScale))

  function updateSplitFromClientX(clientX: number) {
    const box = previewBoxRef.current
    if (!box) return
    const rect = box.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSplitPos(Math.max(0, Math.min(100, Math.round(pct))))
  }

  function renderParamControl(param: EffectParamDef) {
    if (param.kind === 'separator') {
      return <div key={param.id} className={styles.separator} />
    }

    const val = paramValues[param.id]

    if (param.kind === 'int' || param.kind === 'float') {
      const numVal = typeof val === 'number' ? val : param.default
      const formatted =
        param.kind === 'int' ? String(Math.round(numVal)) : Number(numVal).toFixed(2)
      return (
        <div key={param.id} className={styles.paramBlock}>
          <div className={styles.paramHeader}>
            <label htmlFor={`fx-p-${param.id}`} className={styles.paramLabel}>
              {param.label}
            </label>
            <span className={styles.paramValue}>{formatted}</span>
          </div>
          <input
            id={`fx-p-${param.id}`}
            type="range"
            min={param.min}
            max={param.max}
            step={param.step}
            value={numVal}
            className={styles.slider}
            onChange={(e) =>
              setParamValues((prev) => ({
                ...prev,
                [param.id]: Number(e.target.value),
              }))
            }
          />
        </div>
      )
    }

    if (param.kind === 'bool') {
      const boolVal = typeof val === 'boolean' ? val : param.default
      return (
        <div key={param.id} className={styles.boolRow}>
          <span className={styles.paramLabel}>{param.label}</span>
          <button
            type="button"
            className={`${styles.segBtn} ${boolVal ? styles.segBtnActive : ''}`}
            aria-pressed={boolVal}
            onClick={() =>
              setParamValues((prev) => ({ ...prev, [param.id]: !boolVal }))
            }
          >
            {boolVal ? 'Açık' : 'Kapalı'}
          </button>
        </div>
      )
    }

    if (param.kind === 'choice') {
      const choiceIdx = typeof val === 'number' ? val : param.default
      return (
        <div key={param.id} className={styles.paramBlock}>
          <label htmlFor={`fx-p-${param.id}`} className={styles.paramLabel}>
            {param.label}
          </label>
          <select
            id={`fx-p-${param.id}`}
            className={styles.selectInput}
            value={choiceIdx}
            onChange={(e) =>
              setParamValues((prev) => ({
                ...prev,
                [param.id]: Number(e.target.value),
              }))
            }
          >
            {param.options.map((opt, idx) => (
              <option key={`${param.id}-${idx}`} value={idx}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      )
    }

    if (param.kind === 'color') {
      const hex = typeof val === 'string' ? val : param.default
      return (
        <div key={param.id} className={styles.paramBlock}>
          <span className={styles.paramLabel}>{param.label}</span>
          <div className={styles.colorRow}>
            <input
              type="color"
              value={hex}
              className={styles.colorInput}
              aria-label={param.label}
              onChange={(e) =>
                setParamValues((prev) => ({ ...prev, [param.id]: e.target.value }))
              }
            />
            <span className={styles.paramValue}>{hex.toUpperCase()}</span>
          </div>
        </div>
      )
    }

    if (param.kind === 'point') {
      const pt =
        val && typeof val === 'object' ? val : { x: param.defaultX, y: param.defaultY }
      return (
        <div key={param.id} className={styles.paramBlock}>
          <div className={styles.paramHeader}>
            <span className={styles.paramLabel}>{param.label}</span>
            <span className={styles.paramValue}>
              {Math.round(pt.x)}%, {Math.round(pt.y)}%
            </span>
          </div>
          <div className={styles.pointGrid}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={pt.x}
              aria-label={`${param.label} X`}
              className={styles.slider}
              onChange={(e) =>
                setParamValues((prev) => ({
                  ...prev,
                  [param.id]: { x: Number(e.target.value), y: pt.y },
                }))
              }
            />
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={pt.y}
              aria-label={`${param.label} Y`}
              className={styles.slider}
              onChange={(e) =>
                setParamValues((prev) => ({
                  ...prev,
                  [param.id]: { x: pt.x, y: Number(e.target.value) },
                }))
              }
            />
          </div>
        </div>
      )
    }

    if (param.kind === 'text') {
      const txt = typeof val === 'string' ? val : param.default
      return (
        <div key={param.id} className={styles.paramBlock}>
          <label htmlFor={`fx-p-${param.id}`} className={styles.paramLabel}>
            {param.label}
          </label>
          <input
            id={`fx-p-${param.id}`}
            type="text"
            value={txt}
            className={styles.textInput}
            onChange={(e) =>
              setParamValues((prev) => ({ ...prev, [param.id]: e.target.value }))
            }
          />
        </div>
      )
    }

    return null
  }

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Efekt Stüdyosu"
      >
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <span className={styles.title}>Efekt Stüdyosu</span>
            <span className={styles.badge} data-testid="gmic-engine-badge">
              {gmicAvailable
                ? `G'MIC ${GMIC_BANK_VERSION} · ${GMIC_FILTER_COUNT} Efekt`
                : 'Yerel Motor'}
            </span>
            {targetMeta && (
              <span className={styles.badge}>
                {targetMeta.layerName}
                {targetMeta.hasSelection ? ' · Seçili Alan' : ''}
              </span>
            )}
          </div>
          <button
            type="button"
            className={styles.closeIconBtn}
            aria-label="Kapat"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className={styles.workspace}>
          <aside className={styles.sidebar} aria-label="Efekt bankası">
            <div className={styles.searchWrap}>
              <input
                type="search"
                value={searchQuery}
                placeholder="Efekt ara..."
                aria-label="Efekt ara"
                className={styles.searchInput}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className={styles.categoryList} role="tablist" aria-label="Efekt kategorileri">
              {EFFECT_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`${styles.catChip} ${isSelected ? styles.catChipActive : ''}`}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    {cat.label} ({cat.count})
                  </button>
                )
              })}
            </div>

            <div className={styles.effectList} role="listbox" aria-label="Efekt listesi">
              {filteredEffects.length === 0 ? (
                <div className={styles.emptyList}>Eşleşen efekt bulunamadı.</div>
              ) : (
                filteredEffects.map((eff) => {
                  const isActive = eff.id === activeEffect.id
                  return (
                    <button
                      key={eff.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.effectItem} ${isActive ? styles.effectItemActive : ''}`}
                      onClick={() => handleSelectEffect(eff)}
                    >
                      <span className={styles.effectName}>{eff.name}</span>
                      <span className={styles.effectTag}>
                        {eff.engine === 'gmic' ? "G'MIC" : 'Anlık'}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          <section className={styles.stageCol} aria-label="Efekt ön izleme alanı">
            <div className={styles.stageToolbar}>
              <div className={styles.segGroup} role="group" aria-label="Ön izleme görünümü">
                {(
                  [
                    ['split', 'Bölünmüş'],
                    ['after', 'Sonrası'],
                    ['before', 'Öncesi'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={viewMode === mode}
                    className={`${styles.segBtn} ${viewMode === mode ? styles.segBtnActive : ''}`}
                    onClick={() => setViewMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className={styles.segGroup} role="group" aria-label="Ön izleme yakınlaştırma">
                {(
                  [
                    ['fit', 'Sığdır'],
                    ['100', '%100'],
                    ['200', '%200'],
                  ] as const
                ).map(([z, label]) => (
                  <button
                    key={z}
                    type="button"
                    aria-pressed={zoomMode === z}
                    className={`${styles.segBtn} ${zoomMode === z ? styles.segBtnActive : ''}`}
                    onClick={() => setZoomMode(z)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={liveCanvasPreview}
                className={`${styles.segBtn} ${liveCanvasPreview ? styles.segBtnActive : ''}`}
                onClick={() => setLiveCanvasPreview((v) => !v)}
              >
                Tuvalde Göster
              </button>

              <span className={styles.timingReadout} data-testid="effect-timing">
                {isRendering ? 'Hesaplanıyor...' : renderInfo || 'Hazır'}
              </span>
            </div>

            <div ref={previewViewportRef} className={styles.previewViewport}>
              <div
                ref={previewBoxRef}
                className={styles.previewBox}
                style={{ width: `${displayW}px`, height: `${displayH}px` }}
                onPointerDown={(e) => {
                  if (viewMode !== 'split') return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  updateSplitFromClientX(e.clientX)
                }}
                onPointerMove={(e) => {
                  if (viewMode !== 'split' || !e.currentTarget.hasPointerCapture(e.pointerId)) {
                    return
                  }
                  updateSplitFromClientX(e.clientX)
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  className={styles.previewCanvas}
                  style={{ width: `${displayW}px`, height: `${displayH}px` }}
                />

                {viewMode === 'split' && (
                  <>
                    <span className={styles.cornerLabelLeft}>Öncesi</span>
                    <span className={styles.cornerLabelRight}>Sonrası</span>
                    <div
                      className={styles.splitHandle}
                      style={{ left: `${splitPos}%` }}
                      role="slider"
                      tabIndex={0}
                      aria-label="Öncesi ve sonrası bölme çubuğu"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={splitPos}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') {
                          e.preventDefault()
                          setSplitPos((p) => Math.max(0, p - 5))
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault()
                          setSplitPos((p) => Math.min(100, p + 5))
                        }
                      }}
                    >
                      <div className={styles.splitLine} />
                      <div className={styles.splitKnob}>↔</div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>

          <aside className={styles.inspector} aria-label="Efekt parametreleri">
            <div className={styles.inspectorHeader}>
              <div className={styles.inspectorTitleRow}>
                <span className={styles.inspectorTitle}>{activeEffect.name}</span>
                <span className={styles.badge}>
                  {activeEffect.engine === 'gmic' ? "G'MIC" : 'Anlık'}
                </span>
              </div>
              <span className={styles.inspectorMeta}>
                {activeEffect.categoryId}
                {activeEffect.command ? ` · -${activeEffect.command}` : ''}
              </span>
            </div>

            <div className={styles.inspectorBody}>
              <div className={styles.paramBlock}>
                <div className={styles.paramHeader}>
                  <label htmlFor="fx-mix-slider" className={styles.paramLabel}>
                    Efekt Yoğunluğu
                  </label>
                  <span className={styles.paramValue}>%{Math.round(mix * 100)}</span>
                </div>
                <input
                  id="fx-mix-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(mix * 100)}
                  className={styles.slider}
                  onChange={(e) => setMix(Number(e.target.value) / 100)}
                />
              </div>

              <div className={styles.separator} />

              {activeEffect.params.length === 0 ? (
                <div className={styles.noParams}>
                  Bu efekt için ek parametre bulunmuyor; yoğunluğu ayarlayıp doğrudan
                  uygulayabilirsiniz.
                </div>
              ) : (
                activeEffect.params.map(renderParamControl)
              )}
            </div>
          </aside>
        </div>

        <footer className={styles.footer}>
          <span className={`${styles.statusText} ${errorMessage ? styles.errorText : ''}`}>
            {errorMessage ??
              (isApplying
                ? 'Tam çözünürlükte uygulanıyor...'
                : `${ALL_EFFECTS.length} efekt hazır (Çevrimdışı)`)}
          </span>

          <div className={styles.footerActions}>
            <button type="button" className={styles.btn} onClick={handleResetParams}>
              Sıfırla
            </button>
            <button type="button" className={styles.btn} onClick={onClose}>
              İptal
            </button>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={isApplying || Boolean(targetMeta?.locked)}
              onClick={() => void handleApply()}
            >
              {isApplying ? 'Uygulanıyor...' : 'Uygula'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

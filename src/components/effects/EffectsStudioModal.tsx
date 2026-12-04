import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { EffectPreviewEngine, type CanvasSurfaceHandle } from '@/canvas'
import {
  ALL_BANK_ID,
  ALL_CATEGORY_ID,
  ALL_EFFECTS,
  EFFECT_BANKS,
  FEATURED_CATEGORY_ID,
  GMIC_BANK_VERSION,
  findEffectById,
  getBankShortLabel,
  getCategoriesForBank,
  getDefaultEffectParams,
  searchEffects,
  type EffectBankId,
  type EffectDefinition,
  type EffectParamDef,
  type EffectParamValues,
  type LastAppliedEffect,
} from '@/domain'
import { getGmicEngineStatus } from '@/platform/files'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import styles from './EffectsStudioModal.module.css'

type ViewMode = 'split' | 'after' | 'before'
type CollectionMode = 'catalog' | 'favorites' | 'recent'
type StudioDragTarget = 'sidebar' | 'inspector' | 'categories' | 'modal'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 8.0
const ZOOM_STEP_FACTOR = 1.2
const DEFAULT_SIDEBAR_WIDTH = 264
const DEFAULT_INSPECTOR_WIDTH = 256
const DEFAULT_CATEGORY_HEIGHT = 92

type EffectsStudioModalProps = {
  open: boolean
  initialBankId?: EffectBankId | null
  initialEffectId?: string | null
  initialCategory?: string | null
  canvasRef: RefObject<CanvasSurfaceHandle | null>
  onClose: () => void
  onApplied: (last: LastAppliedEffect) => void
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z))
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

/** Monochrome multi-bank Effects Studio with interactive zoom, pan, split-wipe preview, and top layer switcher. */
export function EffectsStudioModal({
  open,
  initialBankId,
  initialEffectId,
  initialCategory,
  canvasRef,
  onClose,
  onApplied,
}: EffectsStudioModalProps) {
  const layers = useDrawingStore((s) => s.layers)
  const activeLayerId = useDrawingStore((s) => s.activeLayerId)
  const layerThumbnails = useDrawingStore((s) => s.layerThumbnails)
  const setActiveLayer = useDrawingStore((s) => s.setActiveLayer)

  const favoriteEffectIds = useWorkspaceStore((s) => s.favoriteEffectIds)
  const recentEffectIds = useWorkspaceStore((s) => s.recentEffectIds)
  const effectsStudioLayout = useWorkspaceStore((s) => s.effectsStudioLayout)
  const toggleFavoriteEffect = useWorkspaceStore((s) => s.toggleFavoriteEffect)
  const recordRecentEffect = useWorkspaceStore((s) => s.recordRecentEffect)
  const setEffectsStudioLayout = useWorkspaceStore((s) => s.setEffectsStudioLayout)
  const resetEffectsStudioLayout = useWorkspaceStore((s) => s.resetEffectsStudioLayout)

  const [gmicAvailable, setGmicAvailable] = useState(false)
  const [selectedLayerId, setSelectedLayerId] = useState<string>('')
  const [collectionMode, setCollectionMode] = useState<CollectionMode>('catalog')
  const [selectedBank, setSelectedBank] = useState<EffectBankId>(ALL_BANK_ID)
  const [selectedCategory, setSelectedCategory] = useState(FEATURED_CATEGORY_ID)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedEffectId, setSelectedEffectId] = useState('local:gaussian-blur')
  const [paramValues, setParamValues] = useState<EffectParamValues>({})
  const [mix, setMix] = useState(1)
  const [viewMode, setViewMode] = useState<ViewMode>('split')
  const [zoomFit, setZoomFit] = useState(true)
  const [zoomFactor, setZoomFactor] = useState(1)
  const [splitPos, setSplitPos] = useState(50)
  const [liveCanvasPreview, setLiveCanvasPreview] = useState(true)
  const [isRendering, setIsRendering] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [renderInfo, setRenderInfo] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [engineSession, setEngineSession] = useState(0)
  const [targetMeta, setTargetMeta] = useState<{
    layerId: string
    layerName: string
    locked: boolean
    hasSelection: boolean
    proxyWidth: number
    proxyHeight: number
  } | null>(null)

  const modalRef = useRef<HTMLDivElement | null>(null)
  const studioDragRef = useRef<{
    target: StudioDragTarget
    pointerId: number
    startX: number
    startY: number
    startValX: number
    startValY: number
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
  const panStateRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
  } | null>(null)
  const [renderVersion, setRenderVersion] = useState(0)
  const [viewportSize, setViewportSize] = useState({ width: 460, height: 420 })
  const [windowWidth, setWindowWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  )

  useEffect(() => {
    if (!open) return
    const onResize = () => setWindowWidth(window.innerWidth)
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  const sidebarWidth = effectsStudioLayout.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH
  const inspectorWidth = effectsStudioLayout.inspectorWidth ?? DEFAULT_INSPECTOR_WIDTH
  const effectiveSidebarW = Math.min(sidebarWidth, Math.max(196, Math.floor(windowWidth * 0.25)))
  const effectiveInspectorW = Math.min(inspectorWidth, Math.max(196, Math.floor(windowWidth * 0.24)))
  const categoryHeight = effectsStudioLayout.categoryHeight ?? DEFAULT_CATEGORY_HEIGHT
  const modalWidth = effectsStudioLayout.modalWidth
  const modalHeight = effectsStudioLayout.modalHeight

  const activeEffect: EffectDefinition = useMemo(() => {
    return findEffectById(selectedEffectId) ?? ALL_EFFECTS[0]
  }, [selectedEffectId])

  const favoriteSet = useMemo(() => new Set(favoriteEffectIds), [favoriteEffectIds])

  const visibleCategories = useMemo(
    () => getCategoriesForBank(selectedBank),
    [selectedBank],
  )

  const filteredEffects = useMemo(() => {
    if (collectionMode === 'favorites') {
      const favDefs = favoriteEffectIds
        .map((id) => findEffectById(id))
        .filter((item): item is EffectDefinition => Boolean(item))
      return searchEffects(favDefs, searchQuery, ALL_CATEGORY_ID, ALL_BANK_ID)
    }
    if (collectionMode === 'recent') {
      const recDefs = recentEffectIds
        .map((id) => findEffectById(id))
        .filter((item): item is EffectDefinition => Boolean(item))
      return searchEffects(recDefs, searchQuery, ALL_CATEGORY_ID, ALL_BANK_ID)
    }
    return searchEffects(ALL_EFFECTS, searchQuery, selectedCategory, selectedBank)
  }, [collectionMode, favoriteEffectIds, recentEffectIds, searchQuery, selectedCategory, selectedBank])

  const orderedLayers = useMemo(() => [...layers].reverse(), [layers])

  // Track preview viewport size for Fit zoom calculation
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

  // Initialize studio selections when opening
  useEffect(() => {
    if (!open) return

    const storeLayerId = useDrawingStore.getState().activeLayerId
    setSelectedLayerId(storeLayerId)

    const requestedEffect = initialEffectId ? findEffectById(initialEffectId) : undefined
    let initBank: EffectBankId = initialBankId ?? ALL_BANK_ID
    let initCat: string = initialCategory ?? FEATURED_CATEGORY_ID
    let picked: EffectDefinition = requestedEffect ?? ALL_EFFECTS[0]

    if (requestedEffect) {
      initBank = initialBankId ?? requestedEffect.bankId
      initCat = initialCategory ?? requestedEffect.categoryId
    } else if (initialBankId) {
      initBank = initialBankId
      const cats = getCategoriesForBank(initBank)
      initCat = initialCategory ?? cats[0]?.id ?? ALL_CATEGORY_ID
      picked = searchEffects(ALL_EFFECTS, '', initCat, initBank)[0] ?? ALL_EFFECTS[0]
    } else if (initialCategory) {
      initBank = ALL_BANK_ID
      initCat = initialCategory
      picked = ALL_EFFECTS.find((e) => e.categoryId === initCat) ?? ALL_EFFECTS[0]
    }

    setCollectionMode('catalog')
    setSelectedBank(initBank)
    setSelectedCategory(initCat)
    setSearchQuery('')
    setSelectedEffectId(picked.id)
    setParamValues(getDefaultEffectParams(picked))
    setMix(1)
    setViewMode('split')
    setSplitPos(50)
    setZoomFit(true)
    setZoomFactor(1)

    let cancelled = false
    void getGmicEngineStatus().then((status) => {
      if (!cancelled) setGmicAvailable(status.available)
    })

    return () => {
      cancelled = true
    }
  }, [open, initialBankId, initialEffectId, initialCategory])

  // Keep selectedLayerId valid if layers change externally
  useEffect(() => {
    if (!open) return
    if (!selectedLayerId || !layers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(activeLayerId)
    }
  }, [open, layers, activeLayerId, selectedLayerId])

  // Capture pixels & build EffectPreviewEngine whenever open or selectedLayerId changes
  useEffect(() => {
    if (!open || !selectedLayerId) return

    const captured = canvasRef.current?.captureEffectTarget(selectedLayerId) ?? null
    if (!captured) {
      setErrorMessage('Hedef katman okunamadı.')
      setTargetMeta(null)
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
    setErrorMessage(
      captured.locked ? 'Hedef katman kilitli — uygulamak için katman kilidini açın.' : null,
    )
    setEngineSession((n) => n + 1)
    setRenderVersion((v) => v + 1)

    const canvasHandle = canvasRef.current
    return () => {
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
  }, [open, selectedLayerId, canvasRef])

  // Switch bank cleanly and ensure an effect inside that bank is active
  const handleSelectBank = useCallback(
    (bankId: EffectBankId) => {
      setCollectionMode('catalog')
      setSelectedBank(bankId)
      const cats = getCategoriesForBank(bankId)
      const nextCat =
        bankId === ALL_BANK_ID ? FEATURED_CATEGORY_ID : (cats[0]?.id ?? ALL_CATEGORY_ID)
      setSelectedCategory(nextCat)
      if (bankId !== ALL_BANK_ID && activeEffect.bankId !== bankId) {
        const firstInBank = searchEffects(ALL_EFFECTS, '', nextCat, bankId)[0]
        if (firstInBank) {
          setSelectedEffectId(firstInBank.id)
          setParamValues(getDefaultEffectParams(firstInBank))
          setMix(1)
        }
      }
    },
    [activeEffect.bankId],
  )

  // Select a new effect from the catalog
  const handleSelectEffect = useCallback((effect: EffectDefinition) => {
    setSelectedEffectId(effect.id)
    setParamValues(getDefaultEffectParams(effect))
    setMix(1)
    setErrorMessage((prev) => (engineRef.current?.target.locked ? prev : null))
  }, [])

  // Switch target layer from top bar
  const handleSelectTargetLayer = useCallback(
    (layerId: string) => {
      if (layerId === selectedLayerId) return
      setSelectedLayerId(layerId)
      setActiveLayer(layerId)
    },
    [selectedLayerId, setActiveLayer],
  )

  // Run preview calculation (immediate for local / cached; 80ms debounced for G'MIC)
  useEffect(() => {
    if (!open || engineSession === 0 || !engineRef.current) return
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
        const tag =
          res.engineUsed === 'gmic' ? "G'MIC" : getBankShortLabel(activeEffect.bankId)
        setRenderInfo(
          res.fromCache
            ? `${res.durationMs.toFixed(0)} ms · Önbellek`
            : `${Math.round(res.durationMs)} ms · ${tag}`,
        )
        setErrorMessage((prev) => (engine.target.locked ? prev : null))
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
    engineSession,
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
  }, [renderVersion, viewMode, splitPos, engineSession])

  const proxyW = targetMeta?.proxyWidth ?? 512
  const proxyH = targetMeta?.proxyHeight ?? 512
  const fitScale = Math.min(viewportSize.width / proxyW, viewportSize.height / proxyH)
  const effectiveScale = zoomFit ? fitScale : zoomFactor
  const displayW = Math.max(48, Math.round(proxyW * effectiveScale))
  const displayH = Math.max(48, Math.round(proxyH * effectiveScale))
  const overflowsViewport =
    displayW > viewportSize.width + 4 || displayH > viewportSize.height + 4

  const applyZoomFactor = useCallback(
    (nextScaleRaw: number, clientX?: number, clientY?: number) => {
      const nextScale = clampZoom(nextScaleRaw)
      const vp = previewViewportRef.current
      if (!vp || clientX === undefined || clientY === undefined) {
        setZoomFit(false)
        setZoomFactor(nextScale)
        return
      }
      const prevScale = Math.max(0.05, effectiveScale)
      const vpRect = vp.getBoundingClientRect()
      const anchorX = vp.scrollLeft + (clientX - vpRect.left)
      const anchorY = vp.scrollTop + (clientY - vpRect.top)
      const ratio = nextScale / prevScale
      setZoomFit(false)
      setZoomFactor(nextScale)
      window.requestAnimationFrame(() => {
        const curVp = previewViewportRef.current
        if (!curVp) return
        curVp.scrollLeft = Math.max(0, anchorX * ratio - (clientX - vpRect.left))
        curVp.scrollTop = Math.max(0, anchorY * ratio - (clientY - vpRect.top))
      })
    },
    [effectiveScale],
  )

  // Non-passive wheel listener on preview viewport so zoom never logs passive preventDefault warnings
  useEffect(() => {
    if (!open) return
    const vp = previewViewportRef.current
    if (!vp) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
      applyZoomFactor(effectiveScale * factor, event.clientX, event.clientY)
    }
    vp.addEventListener('wheel', onWheel, { passive: false })
    return () => vp.removeEventListener('wheel', onWheel)
  }, [open, applyZoomFactor, effectiveScale])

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
      recordRecentEffect(activeEffect.id)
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
  }, [activeEffect, paramValues, mix, targetMeta, isApplying, canvasRef, recordRecentEffect, onApplied, onClose])

  // Keyboard shortcuts inside modal (Escape, Enter, +, -, 0, 1, Space pan)
  useEffect(() => {
    if (!open) return
    function isTypingTarget(t: HTMLElement | null): boolean {
      if (!t) return false
      if (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true
      if (t instanceof HTMLInputElement && t.type !== 'range') return true
      return false
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key === 'Enter') {
        if (isTypingTarget(event.target as HTMLElement | null)) return
        event.preventDefault()
        event.stopPropagation()
        void handleApply()
        return
      }
      if (event.code === 'Space' && !isTypingTarget(event.target as HTMLElement | null)) {
        event.preventDefault()
        setSpaceDown(true)
        return
      }
      if (isTypingTarget(event.target as HTMLElement | null)) return
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        applyZoomFactor(effectiveScale * ZOOM_STEP_FACTOR)
      } else if (event.key === '-') {
        event.preventDefault()
        applyZoomFactor(effectiveScale / ZOOM_STEP_FACTOR)
      } else if (event.key === '0') {
        event.preventDefault()
        setZoomFit(false)
        setZoomFactor(1)
      } else if (event.key === '1') {
        event.preventDefault()
        setZoomFit(true)
      }
    }
    function onKeyUp(event: KeyboardEvent) {
      if (event.code === 'Space') {
        setSpaceDown(false)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      setSpaceDown(false)
    }
  }, [open, onClose, handleApply, applyZoomFactor, effectiveScale])

  if (!open) return null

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

  function startStudioDrag(
    target: StudioDragTarget,
    e: React.PointerEvent<HTMLDivElement>,
  ) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const rect = modalRef.current?.getBoundingClientRect()
    studioDragRef.current = {
      target,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startValX:
        target === 'sidebar'
          ? sidebarWidth
          : target === 'inspector'
            ? inspectorWidth
            : Math.round(rect?.width ?? 1080),
      startValY:
        target === 'categories'
          ? categoryHeight
          : Math.round(rect?.height ?? 720),
    }
  }

  function moveStudioDrag(e: React.PointerEvent<HTMLDivElement>) {
    const drag = studioDragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (drag.target === 'sidebar') {
      setEffectsStudioLayout({ sidebarWidth: drag.startValX + dx })
    } else if (drag.target === 'inspector') {
      setEffectsStudioLayout({ inspectorWidth: drag.startValX - dx })
    } else if (drag.target === 'categories') {
      setEffectsStudioLayout({ categoryHeight: drag.startValY + dy })
    } else if (drag.target === 'modal') {
      setEffectsStudioLayout({
        modalWidth: drag.startValX + dx,
        modalHeight: drag.startValY + dy,
      })
    }
  }

  function endStudioDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (studioDragRef.current?.pointerId === e.pointerId) {
      studioDragRef.current = null
    }
  }

  const localBankCount = ALL_EFFECTS.length
  const canPanWithLeft = overflowsViewport && (spaceDown || viewMode !== 'split')
  const isActiveFav = favoriteSet.has(activeEffect.id)
  const showCategoryStrip = collectionMode === 'catalog' && visibleCategories.length > 1

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={modalRef}
        className={styles.modal}
        style={{
          width: modalWidth ? `${modalWidth}px` : undefined,
          height: modalHeight ? `${modalHeight}px` : undefined,
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Efekt Stüdyosu"
      >
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <span className={styles.title}>Efekt Stüdyosu</span>
            <span className={styles.badge} data-testid="gmic-engine-badge">
              {gmicAvailable
                ? `6 Banka · ${localBankCount} Efekt (G'MIC ${GMIC_BANK_VERSION})`
                : `5 Yerel Banka · ${ALL_EFFECTS.filter((e) => e.engine === 'local').length} Anlık Efekt`}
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

        <div
          className={styles.layerBar}
          role="tablist"
          aria-label="Hedef katman seçici"
          data-testid="effect-layer-bar"
        >
          <span className={styles.layerBarLabel}>Hedef Katman:</span>
          <div className={styles.layerPillScroll}>
            {orderedLayers.map((layer) => {
              const isSelected = layer.id === selectedLayerId
              const thumbUrl = layerThumbnails[layer.id]
              return (
                <button
                  key={layer.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-layer-id={layer.id}
                  className={`${styles.layerPill} ${isSelected ? styles.layerPillActive : ''}`}
                  onClick={() => handleSelectTargetLayer(layer.id)}
                >
                  {thumbUrl ? (
                    <img src={thumbUrl} alt="" className={styles.layerThumb} />
                  ) : (
                    <span className={styles.layerThumb} aria-hidden="true" />
                  )}
                  <span className={styles.layerPillName}>{layer.name}</span>
                  {!layer.visible && <span className={styles.layerFlag}>Gizli</span>}
                  {layer.locked && <span className={styles.layerFlag}>Kilitli</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div
          className={styles.workspace}
          style={{
            gridTemplateColumns: `${effectiveSidebarW}px 6px minmax(220px, 1fr) 6px ${effectiveInspectorW}px`,
          }}
        >
          <aside className={styles.sidebar} aria-label="Efekt bankası" data-testid="fx-sidebar">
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

            <div className={styles.quickTabs} role="tablist" aria-label="Hızlı efekt listeleri">
              <button
                type="button"
                role="tab"
                data-testid="fx-tab-catalog"
                aria-selected={collectionMode === 'catalog'}
                className={`${styles.quickTabBtn} ${collectionMode === 'catalog' ? styles.quickTabBtnActive : ''}`}
                onClick={() => setCollectionMode('catalog')}
              >
                Bankalar
              </button>
              <button
                type="button"
                role="tab"
                data-testid="fx-tab-favorites"
                aria-selected={collectionMode === 'favorites'}
                className={`${styles.quickTabBtn} ${collectionMode === 'favorites' ? styles.quickTabBtnActive : ''}`}
                onClick={() => setCollectionMode('favorites')}
              >
                ★ Favori ({favoriteEffectIds.length})
              </button>
              <button
                type="button"
                role="tab"
                data-testid="fx-tab-recent"
                aria-selected={collectionMode === 'recent'}
                className={`${styles.quickTabBtn} ${collectionMode === 'recent' ? styles.quickTabBtnActive : ''}`}
                onClick={() => setCollectionMode('recent')}
              >
                Son ({recentEffectIds.length})
              </button>
            </div>

            <div
              className={styles.bankList}
              role="tablist"
              aria-label="Efekt bankaları"
              data-testid="effect-bank-bar"
            >
              {EFFECT_BANKS.map((bank) => {
                const isSelected = collectionMode === 'catalog' && selectedBank === bank.id
                return (
                  <button
                    key={bank.id}
                    type="button"
                    role="tab"
                    data-bank-id={bank.id}
                    aria-selected={isSelected}
                    className={`${styles.catChip} ${isSelected ? styles.catChipActive : ''}`}
                    onClick={() => handleSelectBank(bank.id)}
                  >
                    {bank.label} ({bank.count})
                  </button>
                )
              })}
            </div>

            {showCategoryStrip && (
              <>
                <div
                  className={styles.categoryList}
                  role="tablist"
                  aria-label="Efekt kategorileri"
                  data-testid="fx-category-list"
                  style={{ height: `${categoryHeight}px` }}
                >
                  {visibleCategories.map((cat) => {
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
                <div
                  className={styles.rowSplitter}
                  data-testid="fx-resize-categories"
                  role="separator"
                  aria-orientation="horizontal"
                  title="Kategori yüksekliğini ayarla (sıfırlamak için çift tıklayın)"
                  onPointerDown={(e) => startStudioDrag('categories', e)}
                  onPointerMove={moveStudioDrag}
                  onPointerUp={endStudioDrag}
                  onPointerCancel={endStudioDrag}
                  onDoubleClick={() =>
                    setEffectsStudioLayout({ categoryHeight: DEFAULT_CATEGORY_HEIGHT })
                  }
                />
              </>
            )}

            <div className={styles.effectList} role="listbox" aria-label="Efekt listesi">
              {filteredEffects.length === 0 ? (
                <div className={styles.emptyList}>
                  {collectionMode === 'favorites'
                    ? 'Henüz favori efekt eklenmedi; yıldız simgesine tıklayarak ekleyin.'
                    : collectionMode === 'recent'
                      ? 'Henüz uygulanan efekt yok.'
                      : 'Eşleşen efekt bulunamadı.'}
                </div>
              ) : (
                filteredEffects.map((eff) => {
                  const isActive = eff.id === activeEffect.id
                  const isFav = favoriteSet.has(eff.id)
                  return (
                    <div
                      key={eff.id}
                      role="option"
                      aria-selected={isActive}
                      data-effect-id={eff.id}
                      className={`${styles.effectRow} ${isActive ? styles.effectRowActive : ''}`}
                    >
                      <button
                        type="button"
                        className={styles.effectSelectBtn}
                        onClick={() => handleSelectEffect(eff)}
                      >
                        <span className={styles.effectName}>{eff.name}</span>
                        <span className={styles.effectTag}>
                          {getBankShortLabel(eff.bankId)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.favBtn} ${isFav ? styles.favBtnActive : ''}`}
                        aria-pressed={isFav}
                        data-fav-id={eff.id}
                        aria-label={isFav ? `${eff.name} favorilerden çıkar` : `${eff.name} favorilere ekle`}
                        title={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                        onClick={() => toggleFavoriteEffect(eff.id)}
                      >
                        {isFav ? '★' : '☆'}
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </aside>

          <div
            className={styles.colSplitter}
            data-testid="fx-resize-sidebar"
            role="separator"
            aria-orientation="vertical"
            title="Sol menü genişliğini ayarla (sıfırlamak için çift tıklayın)"
            onPointerDown={(e) => startStudioDrag('sidebar', e)}
            onPointerMove={moveStudioDrag}
            onPointerUp={endStudioDrag}
            onPointerCancel={endStudioDrag}
            onDoubleClick={() =>
              setEffectsStudioLayout({ sidebarWidth: DEFAULT_SIDEBAR_WIDTH })
            }
          />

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

              <div className={styles.zoomGroup} role="group" aria-label="Ön izleme yakınlaştırma">
                <button
                  type="button"
                  className={styles.zoomBtn}
                  aria-label="Ön izlemeyi uzaklaştır"
                  onClick={() => applyZoomFactor(effectiveScale / ZOOM_STEP_FACTOR)}
                >
                  −
                </button>
                <input
                  type="range"
                  min={25}
                  max={800}
                  step={5}
                  value={Math.min(800, Math.max(25, Math.round(effectiveScale * 100)))}
                  aria-label="Ön izleme yakınlaştırma seviyesi"
                  data-testid="effect-zoom-slider"
                  className={styles.zoomSlider}
                  onChange={(e) => {
                    setZoomFit(false)
                    setZoomFactor(clampZoom(Number(e.target.value) / 100))
                  }}
                />
                <button
                  type="button"
                  className={styles.zoomBtn}
                  aria-label="Ön izlemeyi yakınlaştır"
                  onClick={() => applyZoomFactor(effectiveScale * ZOOM_STEP_FACTOR)}
                >
                  +
                </button>
                <span className={styles.zoomReadout} data-testid="effect-zoom-readout">
                  %{Math.round(effectiveScale * 100)}
                </span>
                <button
                  type="button"
                  aria-pressed={zoomFit}
                  className={`${styles.segBtn} ${zoomFit ? styles.segBtnActive : ''}`}
                  onClick={() => setZoomFit(true)}
                >
                  Sığdır
                </button>
                <button
                  type="button"
                  aria-pressed={!zoomFit && Math.abs(zoomFactor - 1) < 0.01}
                  className={`${styles.segBtn} ${!zoomFit && Math.abs(zoomFactor - 1) < 0.01 ? styles.segBtnActive : ''}`}
                  onClick={() => {
                    setZoomFit(false)
                    setZoomFactor(1)
                  }}
                >
                  %100
                </button>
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

            <div
              ref={previewViewportRef}
              className={`${styles.previewViewport} ${isPanning ? styles.previewViewportPanning : canPanWithLeft ? styles.previewViewportPannable : ''}`}
              onPointerDown={(e) => {
                const vp = previewViewportRef.current
                if (!vp) return
                const wantPan =
                  e.button === 1 || (e.button === 0 && (spaceDown || viewMode !== 'split' && overflowsViewport))
                if (!wantPan) return
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                panStateRef.current = {
                  pointerId: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollLeft: vp.scrollLeft,
                  scrollTop: vp.scrollTop,
                }
                setIsPanning(true)
              }}
              onPointerMove={(e) => {
                const pan = panStateRef.current
                const vp = previewViewportRef.current
                if (!pan || !vp || pan.pointerId !== e.pointerId) return
                vp.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX)
                vp.scrollTop = pan.scrollTop - (e.clientY - pan.startY)
              }}
              onPointerUp={(e) => {
                if (panStateRef.current?.pointerId === e.pointerId) {
                  panStateRef.current = null
                  setIsPanning(false)
                }
              }}
              onPointerCancel={() => {
                panStateRef.current = null
                setIsPanning(false)
              }}
            >
              <div
                ref={previewBoxRef}
                className={styles.previewBox}
                data-testid="effect-preview-box"
                style={{ width: `${displayW}px`, height: `${displayH}px` }}
                onPointerDown={(e) => {
                  if (viewMode !== 'split' || spaceDown || e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  updateSplitFromClientX(e.clientX)
                }}
                onPointerMove={(e) => {
                  if (
                    viewMode !== 'split' ||
                    spaceDown ||
                    !e.currentTarget.hasPointerCapture(e.pointerId)
                  ) {
                    return
                  }
                  updateSplitFromClientX(e.clientX)
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  className={styles.previewCanvas}
                  style={{
                    width: `${displayW}px`,
                    height: `${displayH}px`,
                    imageRendering: effectiveScale >= 2 ? 'pixelated' : 'auto',
                  }}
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
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        if (e.button !== 0) return
                        e.currentTarget.setPointerCapture(e.pointerId)
                        updateSplitFromClientX(e.clientX)
                      }}
                      onPointerMove={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                        e.stopPropagation()
                        updateSplitFromClientX(e.clientX)
                      }}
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

          <div
            className={styles.colSplitter}
            data-testid="fx-resize-inspector"
            role="separator"
            aria-orientation="vertical"
            title="Sağ parametre paneli genişliğini ayarla (sıfırlamak için çift tıklayın)"
            onPointerDown={(e) => startStudioDrag('inspector', e)}
            onPointerMove={moveStudioDrag}
            onPointerUp={endStudioDrag}
            onPointerCancel={endStudioDrag}
            onDoubleClick={() =>
              setEffectsStudioLayout({ inspectorWidth: DEFAULT_INSPECTOR_WIDTH })
            }
          />

          <aside className={styles.inspector} aria-label="Efekt parametreleri" data-testid="fx-inspector">
            <div className={styles.inspectorHeader}>
              <div className={styles.inspectorTitleRow}>
                <span className={styles.inspectorTitle}>{activeEffect.name}</span>
                <div className={styles.inspectorActions}>
                  <button
                    type="button"
                    className={`${styles.favBtn} ${isActiveFav ? styles.favBtnActive : ''}`}
                    data-testid="fx-active-fav-btn"
                    aria-pressed={isActiveFav}
                    aria-label={isActiveFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    title={isActiveFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    onClick={() => toggleFavoriteEffect(activeEffect.id)}
                  >
                    {isActiveFav ? '★' : '☆'}
                  </button>
                  <span className={styles.badge}>
                    {getBankShortLabel(activeEffect.bankId)}
                  </span>
                </div>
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
                : `${ALL_EFFECTS.length} efekt hazır (6 banka, çevrimdışı)`)}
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
        <div
          className={styles.modalResizeCorner}
          data-testid="fx-resize-modal"
          title="Efekt Stüdyosu penceresini boyutlandır (sıfırlamak için çift tıklayın)"
          onPointerDown={(e) => startStudioDrag('modal', e)}
          onPointerMove={moveStudioDrag}
          onPointerUp={endStudioDrag}
          onPointerCancel={endStudioDrag}
          onDoubleClick={resetEffectsStudioLayout}
        />
      </div>
    </div>
  )
}

import { useEffect, useRef, type RefObject } from 'react'
import {
  MAX_BRUSH_SIZE,
  MIN_BRUSH_SIZE,
  hsvToHex,
  type SelectionCombineMode,
  type WandColorMode,
} from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './ToolPanel.module.css'

type ToolPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
  onDefringe?: () => void
  onRemoveBackground?: () => void
  onSelectSubject?: () => void
  onScanObjects?: () => void
}

function BrushIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M11.8 2.2L13.8 4.2L6.2 11.8L3.4 12.6L4.2 9.8L11.8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function EraserIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.5 3.5L12.5 9.5L8.8 13.2H4.2L2.5 11.5L6.5 3.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M5.2 6.8L9.7 11.3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function BucketIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.5 3.5L11.5 8.5L7.2 12.8C6.6 13.4 5.6 13.4 5 12.8L2.7 10.5C2.1 9.9 2.1 8.9 2.7 8.3L6.5 3.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M5 2.5L7.5 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path
        d="M12.5 10.2C12.5 10.2 14 11.8 14 12.8C14 13.6 13.3 14.2 12.5 14.2C11.7 14.2 11 13.6 11 12.8C11 11.8 12.5 10.2 12.5 10.2Z"
        stroke="currentColor"
        strokeWidth="1.1"
      />
    </svg>
  )
}

function LassoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4.2 4.5C6.5 2.4 11.2 2.8 12.6 5.8C13.9 8.5 11.3 11.8 7.6 11.8C4.4 11.8 2.4 9.5 3.1 6.7"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray="2.2 1.8"
        strokeLinecap="round"
      />
      <circle cx="5.2" cy="12.2" r="1.3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function WandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.8 13.2L9.8 6.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M11.5 2V4.5M11.5 7.5V9M8 5.5H9.5M13.5 5.5H14.8M9.3 3.3L10.3 4.3M12.7 6.7L13.7 7.7M13.7 3.3L12.7 4.3"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  )
}

function ObjectSelectIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2.2"
        y="2.2"
        width="11.6"
        height="11.6"
        rx="1.6"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray="2.2 1.6"
      />
      <circle cx="8" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M8 4.2V5.2M8 10.8V11.8M4.2 8H5.2M10.8 8H11.8"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  )
}

function EyedropperIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M10.8 2.4L13.6 5.2L11.7 7.1L12.3 7.7L11.2 8.8L10.6 8.2L5.6 13.2L2.5 13.8L3.1 10.7L8.1 5.7L7.5 5.1L8.6 4L9.2 4.6L10.8 2.4Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Left floating tool panel with brush, eraser, bucket fill, lasso, magic wand, and active tool options. */
export function ToolPanel({
  containerRef,
  onDefringe,
  onRemoveBackground,
  onSelectSubject,
  onScanObjects,
}: ToolPanelProps) {
  const tool = useDrawingStore((state) => state.tool)
  const setTool = useDrawingStore((state) => state.setTool)
  const activeSize = useDrawingStore((state) =>
    state.tool === 'brush' ? state.brushConfig.size : state.eraserConfig.size,
  )
  const setToolSize = useDrawingStore((state) => state.setToolSize)
  const setSizePreviewVisible = useDrawingStore((state) => state.setSizePreviewVisible)
  const flashSizePreview = useDrawingStore((state) => state.flashSizePreview)

  const fillTolerance = useDrawingStore((state) => state.fillTolerance)
  const wandTolerance = useDrawingStore((state) => state.wandTolerance)
  const wandContiguous = useDrawingStore((state) => state.wandContiguous)
  const wandEdgeAware = useDrawingStore((state) => state.wandEdgeAware)
  const wandColorMode = useDrawingStore((state) => state.wandColorMode)
  const wandDenoise = useDrawingStore((state) => state.wandDenoise)
  const sampleAllLayers = useDrawingStore((state) => state.sampleAllLayers)
  const selectionCombineMode = useDrawingStore((state) => state.selectionCombineMode)
  const objectSelectSensitivity = useDrawingStore((state) => state.objectSelectSensitivity)
  const detectedObjects = useDrawingStore((state) => state.detectedObjects)
  const currentColor = useDrawingStore((state) => state.currentColor)
  const setFillTolerance = useDrawingStore((state) => state.setFillTolerance)
  const setWandTolerance = useDrawingStore((state) => state.setWandTolerance)
  const setWandContiguous = useDrawingStore((state) => state.setWandContiguous)
  const setWandEdgeAware = useDrawingStore((state) => state.setWandEdgeAware)
  const setWandColorMode = useDrawingStore((state) => state.setWandColorMode)
  const setWandDenoise = useDrawingStore((state) => state.setWandDenoise)
  const setSampleAllLayers = useDrawingStore((state) => state.setSampleAllLayers)
  const setSelectionCombineMode = useDrawingStore((state) => state.setSelectionCombineMode)
  const setObjectSelectSensitivity = useDrawingStore((state) => state.setObjectSelectSensitivity)
  const clearDetectedObjects = useDrawingStore((state) => state.clearDetectedObjects)

  const isDraggingSliderRef = useRef(false)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.()
    }
  }, [])

  function handleSizeSliderPointerDown() {
    cleanupDragRef.current?.()
    isDraggingSliderRef.current = true
    setSizePreviewVisible(true)

    function endDrag() {
      isDraggingSliderRef.current = false
      setSizePreviewVisible(false)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
      cleanupDragRef.current = null
    }

    window.addEventListener('pointerup', endDrag, { once: true })
    window.addEventListener('pointercancel', endDrag, { once: true })
    cleanupDragRef.current = () => {
      isDraggingSliderRef.current = false
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
  }

  function openBrushPanel(event: React.MouseEvent) {
    event.preventDefault()
    useWorkspaceStore.getState().setPanelMode('brushes', 'normal')
  }

  const isBrushOrEraser = tool === 'brush' || tool === 'eraser'
  const isFillOrWand = tool === 'fill' || tool === 'wand'
  const isObjectSelect = tool === 'object-select'
  const isSelectionTool = tool === 'select' || tool === 'wand' || isObjectSelect
  const currentHex = hsvToHex(currentColor)
  const activeTolerance = tool === 'fill' ? fillTolerance : wandTolerance
  const combineModes: Array<{ id: SelectionCombineMode; label: string; hint: string }> = [
    { id: 'replace', label: 'Yeni', hint: 'Yeni seçim' },
    { id: 'add', label: 'Ekle', hint: 'Seçime ekle (Shift)' },
    { id: 'subtract', label: 'Çıkar', hint: 'Seçimden çıkar (Alt)' },
  ]
  const wandColorModes: Array<{ id: WandColorMode; label: string; hint: string }> = [
    { id: 'perceptual', label: 'Algısal', hint: 'Dengeli RGB renk mesafesi' },
    { id: 'hue', label: 'Ton', hint: 'Işık/gölgeye dayanıklı renk tonu seçimi' },
    { id: 'oklab', label: 'OKLab', hint: 'Algısal olarak eşit OKLab uzayı' },
  ]

  const compactTools = (
    <div className={styles.compactStack}>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'brush' ? styles.selected : ''}`}
        onClick={() => setTool('brush')}
        onContextMenu={openBrushPanel}
        aria-label="Fırça (B)"
        title="Fırça (B) · Sağ tık: Ayarlar"
      >
        <BrushIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'eraser' ? styles.selected : ''}`}
        onClick={() => setTool('eraser')}
        onContextMenu={openBrushPanel}
        aria-label="Silgi (E)"
        title="Silgi (E) · Sağ tık: Ayarlar"
      >
        <EraserIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'fill' ? styles.selected : ''}`}
        onClick={() => setTool('fill')}
        aria-label="Kova (G)"
        title="Kova (G)"
      >
        <BucketIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'eyedropper' ? styles.selected : ''}`}
        onClick={() => setTool('eyedropper')}
        aria-label="Damlalık (I)"
        title="Damlalık (I)"
      >
        <EyedropperIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'select' ? styles.selected : ''}`}
        onClick={() => setTool('select')}
        aria-label="Serbest Seçim (S)"
        title="Serbest Seçim (S)"
      >
        <LassoIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'wand' ? styles.selected : ''}`}
        onClick={() => setTool('wand')}
        aria-label="Benzer Seç (W)"
        title="Benzer Seç (W)"
      >
        <WandIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'object-select' ? styles.selected : ''}`}
        onClick={() => setTool('object-select')}
        aria-label="Obje Seç (O)"
        title="Akıllı Obje Seç (O)"
      >
        <ObjectSelectIcon />
      </button>
    </div>
  )

  return (
    <FloatingPanel
      id="tools"
      title="Araçlar"
      containerRef={containerRef}
      defaultAnchor="top-left"
      minWidth={176}
      maxWidth={240}
      smallContent={compactTools}
    >
      <div className={styles.normalStack}>
        <div className={styles.toolGrid}>
          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'brush' ? styles.selected : ''}`}
            onClick={() => setTool('brush')}
            onContextMenu={openBrushPanel}
            title="Fırça (B) · Sağ tık: Ayarlar"
          >
            <BrushIcon />
            <span>Fırça</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'eraser' ? styles.selected : ''}`}
            onClick={() => setTool('eraser')}
            onContextMenu={openBrushPanel}
            title="Silgi (E) · Sağ tık: Ayarlar"
          >
            <EraserIcon />
            <span>Silgi</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'fill' ? styles.selected : ''}`}
            onClick={() => setTool('fill')}
            title="Kova (G)"
          >
            <BucketIcon />
            <span>Kova</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'eyedropper' ? styles.selected : ''}`}
            onClick={() => setTool('eyedropper')}
            title="Damlalık (I)"
          >
            <EyedropperIcon />
            <span>Damlalık</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'select' ? styles.selected : ''}`}
            onClick={() => setTool('select')}
            title="Serbest Seçim (S)"
          >
            <LassoIcon />
            <span>Seçim</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'wand' ? styles.selected : ''}`}
            onClick={() => setTool('wand')}
            aria-label="Benzer Seç"
            title="Benzer Seç (W)"
          >
            <WandIcon />
            <span>Benzer</span>
          </button>

          <button
            type="button"
            className={`${styles.toolButton} ${tool === 'object-select' ? styles.selected : ''}`}
            onClick={() => setTool('object-select')}
            aria-label="Obje Seç"
            title="Akıllı Obje Seç (O) · Kutu çiz veya objeye tıkla"
          >
            <ObjectSelectIcon />
            <span>Obje Seç</span>
          </button>
        </div>

        {tool === 'eyedropper' && (
          <>
            <div className={styles.divider} aria-hidden="true" />
            <div className={styles.eyedropperRow}>
              <span className={styles.sizeLabel}>{currentHex.toUpperCase()}</span>
              <span
                className={styles.eyedropperSwatch}
                style={{ backgroundColor: currentHex }}
                aria-label={`Örneklenen renk ${currentHex}`}
              />
            </div>
          </>
        )}

        {isBrushOrEraser && (
          <>
            <div className={styles.divider} aria-hidden="true" />

            <div className={styles.sizeSection}>
              <div className={styles.sizeHeader}>
                <span className={styles.sizeLabel}>Boyut</span>
                <span className={styles.sizeValue}>{activeSize}</span>
              </div>
              <input
                type="range"
                className={styles.sizeSlider}
                min={MIN_BRUSH_SIZE}
                max={MAX_BRUSH_SIZE}
                step={1}
                value={activeSize}
                aria-label={tool === 'brush' ? 'Fırça boyutu' : 'Silgi boyutu'}
                onPointerDown={handleSizeSliderPointerDown}
                onChange={(event) => {
                  setToolSize(Number(event.target.value))
                  if (!isDraggingSliderRef.current) {
                    flashSizePreview()
                  }
                }}
                onBlur={() => {
                  if (!isDraggingSliderRef.current) {
                    setSizePreviewVisible(false)
                  }
                }}
              />
            </div>
          </>
        )}

        {isSelectionTool && (
          <>
            <div className={styles.divider} aria-hidden="true" />
            <div className={styles.combineGroup} role="group" aria-label="Seçim modu">
              {combineModes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`${styles.combineButton} ${
                    selectionCombineMode === mode.id ? styles.selected : ''
                  }`}
                  aria-pressed={selectionCombineMode === mode.id}
                  title={mode.hint}
                  onClick={() => setSelectionCombineMode(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </>
        )}

        {isObjectSelect && (
          <div className={styles.sizeSection}>
            <div className={styles.sizeHeader}>
              <span className={styles.sizeLabel}>Hassasiyet</span>
              <span className={styles.sizeValue}>{objectSelectSensitivity}</span>
            </div>
            <input
              type="range"
              className={styles.sizeSlider}
              min={0}
              max={100}
              step={1}
              value={objectSelectSensitivity}
              aria-label="Obje algılama hassasiyeti"
              onChange={(event) => setObjectSelectSensitivity(Number(event.target.value))}
            />

            <div className={styles.optionRow}>
              <span className={styles.sizeLabel}>Referans</span>
              <button
                type="button"
                className={`${styles.optionToggle} ${sampleAllLayers ? styles.selected : ''}`}
                aria-pressed={sampleAllLayers}
                onClick={() => setSampleAllLayers(!sampleAllLayers)}
              >
                {sampleAllLayers ? 'Tümü' : 'Aktif'}
              </button>
            </div>

            <div className={styles.wandActionStack}>
              {onSelectSubject && (
                <button
                  type="button"
                  className={styles.wandActionButton}
                  title="Sahnedeki ana özneyi otomatik tanı ve seç"
                  onClick={onSelectSubject}
                >
                  Özneyi Seç
                </button>
              )}
              {onScanObjects && (
                <button
                  type="button"
                  className={`${styles.wandActionButton} ${
                    detectedObjects.length > 0 ? styles.selected : ''
                  }`}
                  title="Sahnedeki tüm bağımsız objeleri tara; tek tıkla seç"
                  onClick={() => {
                    if (detectedObjects.length > 0) {
                      clearDetectedObjects()
                    } else {
                      onScanObjects()
                    }
                  }}
                >
                  {detectedObjects.length > 0
                    ? `Taramayı Kapat (${detectedObjects.length})`
                    : 'Objeleri Tara'}
                </button>
              )}
              {onRemoveBackground && (
                <button
                  type="button"
                  className={styles.wandActionButton}
                  title="Kenar renginden arka planı otomatik kaldır ve saçağı temizle"
                  onClick={onRemoveBackground}
                >
                  Arka Plan Sil
                </button>
              )}
            </div>
          </div>
        )}

        {isFillOrWand && (
          <>
            {!isSelectionTool && <div className={styles.divider} aria-hidden="true" />}

            <div className={styles.sizeSection}>
              <div className={styles.sizeHeader}>
                <span className={styles.sizeLabel}>Tolerans</span>
                <span className={styles.sizeValue}>{activeTolerance}</span>
              </div>
              <input
                type="range"
                className={styles.sizeSlider}
                min={0}
                max={100}
                step={1}
                value={activeTolerance}
                aria-label={tool === 'fill' ? 'Kova toleransı' : 'Benzer seç toleransı'}
                onChange={(event) => {
                  const val = Number(event.target.value)
                  if (tool === 'fill') setFillTolerance(val)
                  else setWandTolerance(val)
                }}
              />

              <div className={styles.optionRow}>
                <span className={styles.sizeLabel}>Referans</span>
                <button
                  type="button"
                  className={`${styles.optionToggle} ${sampleAllLayers ? styles.selected : ''}`}
                  aria-pressed={sampleAllLayers}
                  onClick={() => setSampleAllLayers(!sampleAllLayers)}
                >
                  {sampleAllLayers ? 'Tümü' : 'Aktif'}
                </button>
              </div>

              {tool === 'wand' && (
                <>
                  <div className={styles.optionRow}>
                    <span className={styles.sizeLabel}>Bitişik</span>
                    <button
                      type="button"
                      className={`${styles.optionToggle} ${wandContiguous ? styles.selected : ''}`}
                      aria-pressed={wandContiguous}
                      onClick={() => setWandContiguous(!wandContiguous)}
                    >
                      {wandContiguous ? 'Açık' : 'Kapalı'}
                    </button>
                  </div>
                  <div className={styles.optionRow}>
                    <span className={styles.sizeLabel}>Kenar</span>
                    <button
                      type="button"
                      className={`${styles.optionToggle} ${wandEdgeAware ? styles.selected : ''}`}
                      aria-pressed={wandEdgeAware}
                      title="Dokulu/gradyan arka planlarda kenara duyarlı akıllı taşma"
                      onClick={() => setWandEdgeAware(!wandEdgeAware)}
                    >
                      {wandEdgeAware ? 'Açık' : 'Kapalı'}
                    </button>
                  </div>
                  <div className={styles.optionRow}>
                    <span className={styles.sizeLabel}>Düşük Kalite</span>
                    <button
                      type="button"
                      className={`${styles.optionToggle} ${wandDenoise ? styles.selected : ''}`}
                      aria-pressed={wandDenoise}
                      title="JPEG/gürültülü görsellerde kenar koruyucu yumuşatma"
                      onClick={() => setWandDenoise(!wandDenoise)}
                    >
                      {wandDenoise ? 'Açık' : 'Kapalı'}
                    </button>
                  </div>
                  <div className={styles.modeSection}>
                    <span className={styles.sizeLabel}>Algılama Modu</span>
                    <div
                      className={styles.combineGroup}
                      role="group"
                      aria-label="Renk algılama modu"
                    >
                      {wandColorModes.map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          className={`${styles.combineButton} ${
                            wandColorMode === mode.id ? styles.selected : ''
                          }`}
                          aria-pressed={wandColorMode === mode.id}
                          title={mode.hint}
                          onClick={() => setWandColorMode(mode.id)}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(onSelectSubject || onDefringe || onRemoveBackground) && (
                    <div className={styles.wandActionStack}>
                      {onSelectSubject && (
                        <button
                          type="button"
                          className={styles.wandActionButton}
                          title="Sahnedeki ana özneyi otomatik tanı ve seç"
                          onClick={onSelectSubject}
                        >
                          Özneyi Seç
                        </button>
                      )}
                      {onDefringe && (
                        <button
                          type="button"
                          className={styles.wandActionButton}
                          title="Katman kenarlarındaki parlak arka plan saçağını (halo) temizle"
                          onClick={onDefringe}
                        >
                          Saçak Sil
                        </button>
                      )}
                      {onRemoveBackground && (
                        <button
                          type="button"
                          className={styles.wandActionButton}
                          title="Kenar renginden arka planı otomatik kaldır ve saçağı temizle"
                          onClick={onRemoveBackground}
                        >
                          Arka Plan Sil
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </FloatingPanel>
  )
}

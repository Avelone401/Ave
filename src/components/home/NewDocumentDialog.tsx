import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_BIT_DEPTH,
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_DOCUMENT_DPI,
  DOCUMENT_PRESETS,
  MAX_CANVAS_DIMENSION,
  MIN_CANVAS_DIMENSION,
  clampCanvasDimension,
  clampDocumentDpi,
  computeDynamicLayerEstimate,
  type BitDepth,
} from '@/domain'
import { clearAutosaveDraft } from '@/platform/files'
import { useHomeStore } from '@/state'
import styles from './NewDocumentDialog.module.css'

/** New Document dialog implementing PRD §9 presets, bounds, DPI, bit depth, and 3 GB layer budget. */
export function NewDocumentDialog() {
  const open = useHomeStore((state) => state.newDocDialogOpen)
  const lastNewDocument = useHomeStore((state) => state.lastNewDocument)
  const closeDialog = useHomeStore((state) => state.closeNewDocumentDialog)
  const createDocumentFromSpec = useHomeStore((state) => state.createDocumentFromSpec)

  const [width, setWidth] = useState(DEFAULT_CANVAS_WIDTH)
  const [height, setHeight] = useState(DEFAULT_CANVAS_HEIGHT)
  const [dpi, setDpi] = useState(DEFAULT_DOCUMENT_DPI)
  const [bitDepth, setBitDepth] = useState<BitDepth>(DEFAULT_BIT_DEPTH)
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>('square')

  useEffect(() => {
    if (!open) return
    if (lastNewDocument) {
      const safeW = clampCanvasDimension(lastNewDocument.width)
      const safeH = clampCanvasDimension(lastNewDocument.height)
      setWidth(safeW)
      setHeight(safeH)
      setDpi(clampDocumentDpi(lastNewDocument.dpi))
      setBitDepth(lastNewDocument.bitDepth === 16 ? 16 : 8)
      const matched = DOCUMENT_PRESETS.find((p) => p.width === safeW && p.height === safeH)
      setSelectedPresetId(matched ? matched.id : 'last-used')
    } else {
      setWidth(DEFAULT_CANVAS_WIDTH)
      setHeight(DEFAULT_CANVAS_HEIGHT)
      setDpi(DEFAULT_DOCUMENT_DPI)
      setBitDepth(DEFAULT_BIT_DEPTH)
      setSelectedPresetId('square')
    }
  }, [open, lastNewDocument])

  const handleCreate = useCallback(() => {
    const safeW = clampCanvasDimension(width)
    const safeH = clampCanvasDimension(height)
    const safeDpi = clampDocumentDpi(dpi)
    void clearAutosaveDraft().catch(() => {})
    createDocumentFromSpec({
      width: safeW,
      height: safeH,
      dpi: safeDpi,
      bitDepth,
    })
  }, [width, height, dpi, bitDepth, createDocumentFromSpec])

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeDialog()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        handleCreate()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, closeDialog, handleCreate])

  if (!open) return null

  const safeW = clampCanvasDimension(width)
  const safeH = clampCanvasDimension(height)
  const estimate = computeDynamicLayerEstimate(safeW, safeH, bitDepth)
  const mbStr =
    estimate.perLayerMb >= 10
      ? estimate.perLayerMb.toFixed(1)
      : estimate.perLayerMb.toFixed(2)

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeDialog()
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Yeni Belge"
      >
        <header className={styles.header}>
          <span className={styles.title}>Yeni Belge</span>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Kapat"
            onClick={closeDialog}
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <div>
            <div className={styles.sectionLabel}>Hazır Boyutlar</div>
            <div className={styles.presetGrid}>
              {DOCUMENT_PRESETS.map((preset) => {
                const isActive = selectedPresetId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    className={`${styles.presetBtn} ${isActive ? styles.presetBtnActive : ''}`}
                    onClick={() => {
                      setWidth(preset.width)
                      setHeight(preset.height)
                      setDpi(preset.dpi)
                      setSelectedPresetId(preset.id)
                    }}
                  >
                    <span>{preset.name}</span>
                    <span className={styles.presetSub}>
                      {preset.width} × {preset.height}
                    </span>
                  </button>
                )
              })}

              {lastNewDocument && (
                <button
                  type="button"
                  aria-pressed={selectedPresetId === 'last-used'}
                  className={`${styles.presetBtn} ${selectedPresetId === 'last-used' ? styles.presetBtnActive : ''}`}
                  onClick={() => {
                    const nextW = clampCanvasDimension(lastNewDocument.width)
                    const nextH = clampCanvasDimension(lastNewDocument.height)
                    setWidth(nextW)
                    setHeight(nextH)
                    setDpi(lastNewDocument.dpi)
                    setBitDepth(lastNewDocument.bitDepth)
                    const matched = DOCUMENT_PRESETS.find(
                      (p) => p.width === nextW && p.height === nextH,
                    )
                    setSelectedPresetId(matched ? matched.id : 'last-used')
                  }}
                >
                  <span>Son kullanılan</span>
                  <span className={styles.presetSub}>
                    {lastNewDocument.width} × {lastNewDocument.height} · {lastNewDocument.bitDepth}-bit
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className={styles.dimRow}>
            <div className={styles.field}>
              <label htmlFor="ave-doc-width" className={styles.fieldLabel}>
                Genişlik (px · en fazla {MAX_CANVAS_DIMENSION})
              </label>
              <input
                id="ave-doc-width"
                type="number"
                min={MIN_CANVAS_DIMENSION}
                max={MAX_CANVAS_DIMENSION}
                value={width}
                className={styles.numInput}
                onChange={(e) => {
                  const nextW = Number(e.target.value)
                  setWidth(nextW)
                  const matched = DOCUMENT_PRESETS.find(
                    (p) => p.width === nextW && p.height === safeH,
                  )
                  setSelectedPresetId(matched ? matched.id : null)
                }}
                onBlur={() => setWidth(clampCanvasDimension(width))}
              />
            </div>

            <button
              type="button"
              className={styles.swapBtn}
              title="Genişlik ve yüksekliği değiştir"
              aria-label="Boyutları değiştir"
              onClick={() => {
                setWidth(height)
                setHeight(width)
                const matched = DOCUMENT_PRESETS.find(
                  (p) => p.width === height && p.height === width,
                )
                setSelectedPresetId(matched ? matched.id : null)
              }}
            >
              ↔
            </button>

            <div className={styles.field}>
              <label htmlFor="ave-doc-height" className={styles.fieldLabel}>
                Yükseklik (px · en fazla {MAX_CANVAS_DIMENSION})
              </label>
              <input
                id="ave-doc-height"
                type="number"
                min={MIN_CANVAS_DIMENSION}
                max={MAX_CANVAS_DIMENSION}
                value={height}
                className={styles.numInput}
                onChange={(e) => {
                  const nextH = Number(e.target.value)
                  setHeight(nextH)
                  const matched = DOCUMENT_PRESETS.find(
                    (p) => p.width === safeW && p.height === nextH,
                  )
                  setSelectedPresetId(matched ? matched.id : null)
                }}
                onBlur={() => setHeight(clampCanvasDimension(height))}
              />
            </div>
          </div>

          <div className={styles.metaGrid}>
            <div className={styles.field}>
              <span className={styles.fieldLabel}>Çözünürlük (DPI)</span>
              <div className={styles.segGroup}>
                {[72, 150, 300].map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={dpi === val}
                    className={`${styles.segBtn} ${dpi === val ? styles.segBtnActive : ''}`}
                    onClick={() => setDpi(val)}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>Renk Derinliği</span>
              <div className={styles.segGroup}>
                {([8, 16] as const).map((depth) => (
                  <button
                    key={depth}
                    type="button"
                    aria-pressed={bitDepth === depth}
                    className={`${styles.segBtn} ${bitDepth === depth ? styles.segBtnActive : ''}`}
                    onClick={() => setBitDepth(depth)}
                  >
                    {depth}-bit
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.memoryBox} data-testid="new-doc-memory-estimate">
            <span>
              Katman başına ~{mbStr} MB · 3 GB bütçede ~{estimate.maxLayers} katman
            </span>
            <span className={styles.profileNote}>sRGB</span>
          </div>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.btn} onClick={closeDialog}>
            İptal
          </button>
          <button type="button" className={styles.btnPrimary} onClick={handleCreate}>
            Oluştur
          </button>
        </footer>
      </div>
    </div>
  )
}

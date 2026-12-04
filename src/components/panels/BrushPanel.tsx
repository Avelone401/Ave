import type { RefObject } from 'react'
import { DEFAULT_BRUSH_PRESETS, type BrushKind } from '@/domain'
import { useDrawingStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './BrushPanel.module.css'

type BrushPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
}

function PresetPreviewIcon({ kind }: { kind: BrushKind }) {
  switch (kind) {
    case 'sharp':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <path
            d="M2 7.5L8 4.5L15.5 7.5L22 4"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="butt"
            strokeLinejoin="miter"
          />
        </svg>
      )
    case 'sketch':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <path
            d="M2 8.5C6.5 4.5 11.5 9.5 16 4.5C18.5 2.5 20.5 5 22 4"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeDasharray="2 1.2"
            strokeLinecap="round"
          />
        </svg>
      )
    case 'ink':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <path
            d="M2 8C7 3 13 9 22 3.5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      )
    case 'marker':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <path
            d="M3 7.5L21 4.5"
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="butt"
            opacity="0.7"
          />
        </svg>
      )
    case 'airbrush':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="1.4" fill="currentColor" opacity="0.45" />
          <circle cx="11" cy="5.5" r="2.1" fill="currentColor" opacity="0.55" />
          <circle cx="16.5" cy="6.2" r="1.7" fill="currentColor" opacity="0.45" />
          <circle cx="20.5" cy="5.5" r="1.1" fill="currentColor" opacity="0.35" />
        </svg>
      )
    case 'pixel':
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <rect x="2" y="6" width="3.5" height="3.5" fill="currentColor" />
          <rect x="6" y="4" width="3.5" height="3.5" fill="currentColor" />
          <rect x="10" y="4" width="3.5" height="3.5" fill="currentColor" />
          <rect x="14" y="6" width="3.5" height="3.5" fill="currentColor" />
          <rect x="18" y="4" width="3.5" height="3.5" fill="currentColor" />
        </svg>
      )
    case 'pen':
    default:
      return (
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
          <path
            d="M2 7.5C7.5 3.5 15 8.5 22 4.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )
  }
}

/** Floating brushes panel with 6 presets and opacity/softness/pressure controls. */
export function BrushPanel({ containerRef }: BrushPanelProps) {
  const tool = useDrawingStore((state) => state.tool)
  const activeBrushId = useDrawingStore((state) => state.activeBrushId)
  const brushConfig = useDrawingStore((state) => state.brushConfig)
  const eraserConfig = useDrawingStore((state) => state.eraserConfig)
  const selectBrushPreset = useDrawingStore((state) => state.selectBrushPreset)
  const setToolOpacity = useDrawingStore((state) => state.setToolOpacity)
  const setToolSoftness = useDrawingStore((state) => state.setToolSoftness)
  const setToolPressureEnabled = useDrawingStore((state) => state.setToolPressureEnabled)
  const setToolStabilizer = useDrawingStore((state) => state.setToolStabilizer)
  const setToolPigmentMix = useDrawingStore((state) => state.setToolPigmentMix)

  const activeConfig = tool === 'eraser' ? eraserConfig : brushConfig
  const opacityPercent = Math.round(activeConfig.opacity * 100)
  const softnessPercent = Math.round(activeConfig.softness * 100)
  const stabilizerPercent = Math.round((activeConfig.stabilizer ?? 0) * 100)
  const pressureEnabled = activeConfig.pressureEnabled !== false
  const pigmentMixEnabled = activeConfig.pigmentMix === true

  const smallContent = (
    <div className={styles.compactStack}>
      {DEFAULT_BRUSH_PRESETS.map((preset) => {
        const isSelected = tool === 'brush' && activeBrushId === preset.id
        return (
          <button
            key={preset.id}
            type="button"
            className={`${styles.compactButton} ${isSelected ? styles.selected : ''}`}
            onClick={() => selectBrushPreset(preset.id)}
            aria-label={preset.name}
            title={preset.name}
          >
            <PresetPreviewIcon kind={preset.id} />
          </button>
        )
      })}
    </div>
  )

  return (
    <FloatingPanel
      id="brushes"
      title="Fırçalar"
      containerRef={containerRef}
      defaultAnchor="top-left"
      minWidth={170}
      maxWidth={260}
      smallContent={smallContent}
    >
      <div className={styles.content}>
        <div className={styles.presetList}>
          {DEFAULT_BRUSH_PRESETS.map((preset) => {
            const isSelected = tool === 'brush' && activeBrushId === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                className={`${styles.presetButton} ${isSelected ? styles.selected : ''}`}
                onClick={() => selectBrushPreset(preset.id)}
              >
                <span className={styles.presetName}>{preset.name}</span>
                <PresetPreviewIcon kind={preset.id} />
              </button>
            )
          })}
        </div>

        {(tool === 'brush' || tool === 'eraser') && (
          <>
            <div className={styles.divider} aria-hidden="true" />

            <div className={styles.settings}>
              <label className={styles.sliderRow}>
                <span className={styles.sliderHeader}>
                  <span>Opaklık</span>
                  <span className={styles.sliderValue}>%{opacityPercent}</span>
                </span>
                <input
                  type="range"
                  className={styles.slider}
                  min={1}
                  max={100}
                  step={1}
                  value={opacityPercent}
                  aria-label="Fırça opaklığı"
                  onChange={(event) =>
                    setToolOpacity(Number(event.target.value) / 100)
                  }
                />
              </label>

              <label className={styles.sliderRow}>
                <span className={styles.sliderHeader}>
                  <span>Yumuşaklık</span>
                  <span className={styles.sliderValue}>%{softnessPercent}</span>
                </span>
                <input
                  type="range"
                  className={styles.slider}
                  min={0}
                  max={100}
                  step={1}
                  value={softnessPercent}
                  aria-label="Fırça yumuşaklığı"
                  onChange={(event) =>
                    setToolSoftness(Number(event.target.value) / 100)
                  }
                />
              </label>

              <label className={styles.sliderRow}>
                <span className={styles.sliderHeader}>
                  <span>Stabilizer</span>
                  <span className={styles.sliderValue}>%{stabilizerPercent}</span>
                </span>
                <input
                  type="range"
                  className={styles.slider}
                  data-testid="brush-stabilizer-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={stabilizerPercent}
                  aria-label="Fırça dengeleyici"
                  onChange={(event) =>
                    setToolStabilizer(Number(event.target.value) / 100)
                  }
                />
              </label>

              <div className={styles.pressureRow}>
                <span className={styles.pressureLabel}>Basınç</span>
                <button
                  type="button"
                  className={`${styles.toggleButton} ${pressureEnabled ? styles.selected : ''}`}
                  aria-pressed={pressureEnabled}
                  onClick={() => setToolPressureEnabled(!pressureEnabled)}
                >
                  {pressureEnabled ? 'Açık' : 'Kapalı'}
                </button>
              </div>

              {tool === 'brush' && (
                <div className={styles.pressureRow}>
                  <span className={styles.pressureLabel}>Pigment Karışımı</span>
                  <button
                    type="button"
                    data-testid="brush-pigment-toggle"
                    className={`${styles.toggleButton} ${pigmentMixEnabled ? styles.selected : ''}`}
                    aria-pressed={pigmentMixEnabled}
                    title="Doğal boya pigmenti gibi karıştır (Sarı + Mavi = Yeşil)"
                    onClick={() => setToolPigmentMix(!pigmentMixEnabled)}
                  >
                    {pigmentMixEnabled ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </FloatingPanel>
  )
}

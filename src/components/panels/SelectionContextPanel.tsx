import { useEffect, useState, type RefObject } from 'react'
import { isIdentityTransform, type SelectionMode, type SelectionTransform } from '@/domain'
import { useDrawingStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './SelectionContextPanel.module.css'

export type SelectionContextActions = {
  onStartMode: (mode: SelectionMode) => void
  onUpdateTransform: (patch: Partial<SelectionTransform>) => void
  onResetTransform: () => void
  onCut: () => void
  onCopy: () => void
  onPaste: () => void
  onDelete: () => void
  onSeparateLayer: () => void
  onCopyToNewLayer: () => void
  onInvert: () => void
  onExpand: () => void
  onContract: () => void
  onRefineEdge?: () => void
  onDefringe: () => void
  onFlip: () => void
  onApply: () => void
  onCancel: () => void
}

type SelectionContextPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
  actions: SelectionContextActions
}

function MoveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2V14M2 8H14M8 2L6 4M8 2L10 4M8 14L6 12M8 14L10 12M2 8L4 6M2 8L4 10M14 8L12 6M14 8L12 10"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CutIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="4.5" cy="11.5" r="2" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="11.5" cy="11.5" r="2" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M5.8 9.9L12 3M10.2 9.9L4 3"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="5.5" y="5.5" width="7.5" height="8" rx="1" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M10.5 5.5V3.5C10.5 3 10 2.5 9.5 2.5H3.5C3 2.5 2.5 3 2.5 3.5V10.5C2.5 11 3 11.5 3.5 11.5H5.5"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  )
}

function PasteIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3.5" y="4" width="9" height="9.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6 2.5H10V4.5H6V2.5Z" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function DeleteIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3.5 4.5H12.5M6 4.5V3H10V4.5M5 4.5L5.5 13H10.5L11 4.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SeparateLayerIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 10.5L8 13L13.5 10.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M8 2.5L12.5 5L8 7.5L3.5 5L8 2.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

function NewLayerIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 9.5L8 12.5L13.5 9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M8 3V8M5.5 5.5H10.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

function ScaleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" />
      <path d="M6 10L10 6M10 6H7.5M10 6V8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function RotateIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M12.5 8A4.5 4.5 0 1 1 11 4.6"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path d="M11.5 2.5V5H9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function FlipIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2.5V13.5" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" />
      <path d="M6 5L2.5 8L6 11V5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M10 5L13.5 8L10 11V5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

function AspectLockIcon({ locked }: { locked: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="4" y="7" width="8" height="6" rx="1" stroke="currentColor" strokeWidth="1.2" />
      <path
        d={locked ? 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2' : 'M5.5 7V5a2.5 2.5 0 0 1 4.6-1.3'}
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Floating context panel shown when a free selection is active (PRD §7.3). */
export function SelectionContextPanel({
  containerRef,
  actions,
}: SelectionContextPanelProps) {
  const selection = useDrawingStore((state) => state.selection)
  const hasClipboard = useDrawingStore((state) => state.clipboard !== null)
  const [aspectLocked, setAspectLocked] = useState(true)
  const [widthDraft, setWidthDraft] = useState('')
  const [heightDraft, setHeightDraft] = useState('')
  const [angleDraft, setAngleDraft] = useState('')

  const liveWidth = selection
    ? Math.max(1, Math.round(selection.bounds.width * Math.abs(selection.transform.scaleX)))
    : 0
  const liveHeight = selection
    ? Math.max(1, Math.round(selection.bounds.height * Math.abs(selection.transform.scaleY)))
    : 0
  const liveAngleDeg = selection
    ? Math.round((((selection.transform.rotation * 180) / Math.PI) % 360 + 540) % 360 - 180)
    : 0

  useEffect(() => {
    if (!selection) return
    setWidthDraft(String(liveWidth))
    setHeightDraft(String(liveHeight))
    setAngleDraft(String(liveAngleDeg))
  }, [selection, liveWidth, liveHeight, liveAngleDeg])

  if (!selection) {
    return null
  }

  const isTransformed = !isIdentityTransform(selection.transform)
  const showTransformControls =
    selection.mode === 'scale' || selection.mode === 'rotate' || isTransformed

  function commitWidth() {
    if (!selection) return
    const parsed = Number.parseFloat(widthDraft)
    if (!Number.isFinite(parsed) || parsed < 1) {
      setWidthDraft(String(liveWidth))
      return
    }
    const baseW = Math.max(1, selection.bounds.width)
    const signX = selection.transform.scaleX < 0 ? -1 : 1
    const nextAbsX = Math.min(10, Math.max(0.05, parsed / baseW))
    if (aspectLocked) {
      const curAbsX = Math.max(0.05, Math.abs(selection.transform.scaleX))
      const curAbsY = Math.max(0.05, Math.abs(selection.transform.scaleY))
      const signY = selection.transform.scaleY < 0 ? -1 : 1
      const ratio = nextAbsX / curAbsX
      const nextAbsY = Math.min(10, Math.max(0.05, curAbsY * ratio))
      actions.onUpdateTransform({
        scaleX: signX * nextAbsX,
        scaleY: signY * nextAbsY,
      })
    } else {
      actions.onUpdateTransform({ scaleX: signX * nextAbsX })
    }
  }

  function commitHeight() {
    if (!selection) return
    const parsed = Number.parseFloat(heightDraft)
    if (!Number.isFinite(parsed) || parsed < 1) {
      setHeightDraft(String(liveHeight))
      return
    }
    const baseH = Math.max(1, selection.bounds.height)
    const signY = selection.transform.scaleY < 0 ? -1 : 1
    const nextAbsY = Math.min(10, Math.max(0.05, parsed / baseH))
    if (aspectLocked) {
      const curAbsX = Math.max(0.05, Math.abs(selection.transform.scaleX))
      const curAbsY = Math.max(0.05, Math.abs(selection.transform.scaleY))
      const signX = selection.transform.scaleX < 0 ? -1 : 1
      const ratio = nextAbsY / curAbsY
      const nextAbsX = Math.min(10, Math.max(0.05, curAbsX * ratio))
      actions.onUpdateTransform({
        scaleX: signX * nextAbsX,
        scaleY: signY * nextAbsY,
      })
    } else {
      actions.onUpdateTransform({ scaleY: signY * nextAbsY })
    }
  }

  function commitAngle() {
    const parsed = Number.parseFloat(angleDraft)
    if (!Number.isFinite(parsed)) {
      setAngleDraft(String(liveAngleDeg))
      return
    }
    actions.onUpdateTransform({ rotation: (parsed * Math.PI) / 180 })
  }

  function handleNumericKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    commitFn: () => void,
    resetValue: string,
    setDraft: (val: string) => void,
  ) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitFn()
      event.currentTarget.blur()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setDraft(resetValue)
      event.currentTarget.blur()
    }
  }

  const items = [
    {
      label: 'Taşı',
      icon: <MoveIcon />,
      selected: selection.mode === 'move',
      disabled: false,
      onClick: () => actions.onStartMode(selection.mode === 'move' ? 'idle' : 'move'),
    },
    {
      label: 'Kes',
      icon: <CutIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onCut,
    },
    {
      label: 'Kopyala',
      icon: <CopyIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onCopy,
    },
    {
      label: 'Yapıştır',
      icon: <PasteIcon />,
      selected: false,
      disabled: !hasClipboard,
      onClick: actions.onPaste,
    },
    {
      label: 'Sil',
      icon: <DeleteIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onDelete,
    },
    {
      label: 'Katmandan Ayır',
      icon: <SeparateLayerIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onSeparateLayer,
    },
    {
      label: 'Yeni Katman',
      icon: <NewLayerIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onCopyToNewLayer,
    },
    {
      label: 'Boyutunu Ayarla',
      icon: <ScaleIcon />,
      selected: selection.mode === 'scale',
      disabled: false,
      onClick: () => actions.onStartMode(selection.mode === 'scale' ? 'idle' : 'scale'),
    },
    {
      label: 'Döndür',
      icon: <RotateIcon />,
      selected: selection.mode === 'rotate',
      disabled: false,
      onClick: () => actions.onStartMode(selection.mode === 'rotate' ? 'idle' : 'rotate'),
    },
    {
      label: 'Çevir',
      icon: <FlipIcon />,
      selected: false,
      disabled: false,
      onClick: actions.onFlip,
    },
  ]

  const smallContent = (
    <div className={styles.compactStack}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          className={`${styles.compactButton} ${item.selected ? styles.selected : ''}`}
          disabled={item.disabled}
          onClick={item.onClick}
          aria-label={item.label}
          title={item.label}
        >
          {item.icon}
        </button>
      ))}
    </div>
  )

  return (
    <FloatingPanel
      id="selection"
      title="Seçim"
      containerRef={containerRef}
      defaultAnchor="top-left"
      minWidth={170}
      maxWidth={260}
      smallContent={smallContent}
    >
      <div className={styles.normalStack}>
        {items.map((item, idx) => (
          <div key={item.label}>
            {(idx === 5 || idx === 7) && <div className={styles.divider} aria-hidden="true" />}
            <button
              type="button"
              className={`${styles.actionButton} ${item.selected ? styles.selected : ''}`}
              disabled={item.disabled}
              onClick={item.onClick}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          </div>
        ))}

        {showTransformControls && (
          <div className={styles.transformNumeric} data-testid="transform-numeric-panel">
            <div className={styles.transformRow}>
              <label className={styles.transformField} title="Genişlik (px)">
                <span className={styles.transformFieldLabel}>G</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Genişlik (px)"
                  className={styles.transformInput}
                  value={widthDraft}
                  onChange={(e) => setWidthDraft(e.target.value)}
                  onBlur={commitWidth}
                  onKeyDown={(e) =>
                    handleNumericKeyDown(e, commitWidth, String(liveWidth), setWidthDraft)
                  }
                />
              </label>
              <button
                type="button"
                className={`${styles.transformMiniBtn} ${aspectLocked ? styles.transformLockActive : ''}`}
                aria-label="Oran kilidi"
                aria-pressed={aspectLocked}
                title={aspectLocked ? 'En-boy oranı kilitli' : 'En-boy oranı serbest'}
                onClick={() => setAspectLocked((v) => !v)}
              >
                <AspectLockIcon locked={aspectLocked} />
              </button>
              <label className={styles.transformField} title="Yükseklik (px)">
                <span className={styles.transformFieldLabel}>Y</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Yükseklik (px)"
                  className={styles.transformInput}
                  value={heightDraft}
                  onChange={(e) => setHeightDraft(e.target.value)}
                  onBlur={commitHeight}
                  onKeyDown={(e) =>
                    handleNumericKeyDown(e, commitHeight, String(liveHeight), setHeightDraft)
                  }
                />
              </label>
            </div>
            <div className={styles.transformAngleRow}>
              <label className={styles.transformField} title="Açı (derece)">
                <span className={styles.transformFieldLabel}>Açı</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Açı (derece)"
                  className={styles.transformInput}
                  value={angleDraft}
                  onChange={(e) => setAngleDraft(e.target.value)}
                  onBlur={commitAngle}
                  onKeyDown={(e) =>
                    handleNumericKeyDown(e, commitAngle, String(liveAngleDeg), setAngleDraft)
                  }
                />
              </label>
              <button
                type="button"
                className={styles.transformMiniBtn}
                title="Saat yönünde 90° döndür"
                onClick={() =>
                  actions.onUpdateTransform({
                    rotation: selection.transform.rotation + Math.PI / 2,
                  })
                }
              >
                +90°
              </button>
              <button
                type="button"
                className={styles.transformMiniBtn}
                disabled={!isTransformed}
                title="Dönüşümü sıfırla"
                onClick={actions.onResetTransform}
              >
                Sıfırla
              </button>
            </div>
            <div className={styles.transformHint}>
              Köşe: Orantılı · Shift: Serbest · Alt: Merkez
            </div>
          </div>
        )}

        <div className={styles.divider} aria-hidden="true" />
        <div className={styles.refineSection}>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.refineButton}`}
            disabled={isTransformed}
            onClick={actions.onInvert}
            title="Seçimi Ters Çevir (Ctrl+Shift+I)"
          >
            <span>Ters Çevir</span>
          </button>
          <div className={styles.footerActions}>
            <button
              type="button"
              className={`${styles.actionButton} ${styles.refineButton}`}
              disabled={isTransformed}
              onClick={actions.onContract}
              title="Seçimi 1 px daralt"
            >
              <span>Daralt -1</span>
            </button>
            <button
              type="button"
              className={`${styles.actionButton} ${styles.refineButton}`}
              disabled={isTransformed}
              onClick={actions.onExpand}
              title="Seçimi 1 px genişlet"
            >
              <span>Genişlet +1</span>
            </button>
          </div>
          {actions.onRefineEdge && (
            <button
              type="button"
              className={`${styles.actionButton} ${styles.refineButton}`}
              disabled={isTransformed}
              onClick={actions.onRefineEdge}
              title="Seçim kenarlarını gerçek görüntü sınırlarına akıllıca kilitle ve pürüzsüzleştir"
            >
              <span>Kenarı İyileştir</span>
            </button>
          )}
          <button
            type="button"
            className={`${styles.actionButton} ${styles.refineButton}`}
            disabled={isTransformed}
            onClick={actions.onDefringe}
            title="Kenarlardaki arka plan saçağını / haloyu temizle"
          >
            <span>Saçak Temizle</span>
          </button>
        </div>

        <div className={styles.divider} aria-hidden="true" />
        <div
          className={
            isTransformed ? styles.footerActions : styles.footerActionsSingle
          }
        >
          {isTransformed && (
            <button
              type="button"
              className={`${styles.actionButton} ${styles.applyButton}`}
              onClick={actions.onApply}
              title="Dönüşümü Uygula (Enter)"
            >
              <span>Uygula</span>
            </button>
          )}
          <button
            type="button"
            className={`${styles.actionButton} ${styles.cancelButton}`}
            onClick={actions.onCancel}
            title="Seçimi İptal Et (Esc)"
          >
            <span>İptal</span>
          </button>
        </div>
      </div>
    </FloatingPanel>
  )
}

import { useState, type RefObject } from 'react'
import type { BlendMode } from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './LayersPanel.module.css'

type LayersPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
  onMergeDown: () => void
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M1.5 8C3 5 5.3 3.5 8 3.5C10.7 3.5 13 5 14.5 8C13 11 10.7 12.5 8 12.5C5.3 12.5 3 11 1.5 8Z"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <circle cx="8" cy="8" r="1.8" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 2.5L13.5 13.5M4.5 5C3.3 5.8 2.3 6.8 1.5 8C3 11 5.3 12.5 8 12.5C9.2 12.5 10.4 12.1 11.4 11.5M6.8 3.7C7.2 3.6 7.6 3.5 8 3.5C10.7 3.5 13 5 14.5 8C14 9 13.4 9.9 12.6 10.6"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function LockIcon({ locked }: { locked: boolean }) {
  return locked ? (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M5.5 7V5C5.5 3.6 6.6 2.5 8 2.5C9.4 2.5 10.5 3.6 10.5 5V7"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  ) : (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M5.5 7V5C5.5 3.6 6.6 2.5 8 2.5C9 2.5 9.9 3.1 10.3 4"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

function MergeDownIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2.5V10M8 10L5.2 7.2M8 10L10.8 7.2M3 13H13"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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

/** Floating layers panel supporting creation, merge down, deletion, rename, lock, hide, opacity, blend mode, and drag-reorder. */
export function LayersPanel({ containerRef, onMergeDown }: LayersPanelProps) {
  const layers = useDrawingStore((state) => state.layers)
  const activeLayerId = useDrawingStore((state) => state.activeLayerId)
  const isolatedLayerId = useDrawingStore((state) => state.isolatedLayerId)
  const layerThumbnails = useDrawingStore((state) => state.layerThumbnails)
  const panelHeight = useWorkspaceStore((state) => state.panels.layers.height)
  const setActiveLayer = useDrawingStore((state) => state.setActiveLayer)
  const addLayer = useDrawingStore((state) => state.addLayer)
  const deleteLayer = useDrawingStore((state) => state.deleteLayer)
  const renameLayer = useDrawingStore((state) => state.renameLayer)
  const toggleLayerVisibility = useDrawingStore((state) => state.toggleLayerVisibility)
  const toggleLayerLock = useDrawingStore((state) => state.toggleLayerLock)
  const toggleLayerAlphaLock = useDrawingStore((state) => state.toggleLayerAlphaLock)
  const toggleLayerClippingMask = useDrawingStore((state) => state.toggleLayerClippingMask)
  const toggleIsolateLayer = useDrawingStore((state) => state.toggleIsolateLayer)
  const setLayerOpacity = useDrawingStore((state) => state.setLayerOpacity)
  const setLayerBlendMode = useDrawingStore((state) => state.setLayerBlendMode)
  const reorderLayer = useDrawingStore((state) => state.reorderLayer)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const activeLayer = layers.find((layer) => layer.id === activeLayerId) ?? layers[0]
  const activeLayerIndex = layers.findIndex((layer) => layer.id === activeLayer?.id)
  const activeCanClip = activeLayerIndex > 0
  const canMergeDown =
    activeLayerIndex > 0 &&
    activeLayer !== undefined &&
    !activeLayer.locked &&
    !layers[activeLayerIndex - 1].locked
  const activeOpacityPercent = activeLayer ? Math.round(activeLayer.opacity * 100) : 100

  // Display top-most layer first while keeping bottom -> top array order in the store.
  const displayLayers = [...layers].reverse()

  function startRename(id: string, currentName: string) {
    setEditingId(id)
    setDraftName(currentName)
  }

  function commitRename(id: string) {
    if (draftName.trim()) {
      renameLayer(id, draftName)
    }
    setEditingId(null)
  }

  const compactContent = (
    <div className={styles.compactStack}>
      <span className={styles.compactCount} title={`${layers.length} katman`}>
        {layers.length}
      </span>
      <button
        type="button"
        className={styles.compactAdd}
        onClick={addLayer}
        aria-label="Yeni Katman"
        title="Yeni Katman"
      >
        <PlusIcon />
      </button>
    </div>
  )

  return (
    <FloatingPanel
      id="layers"
      title="Katmanlar"
      containerRef={containerRef}
      defaultAnchor="top-right"
      minWidth={230}
      maxWidth={360}
      minHeight={190}
      maxHeight={520}
      smallContent={compactContent}
    >
      <div className={styles.content}>
        {activeLayer && (
          <div className={styles.controls}>
            <select
              className={styles.blendSelect}
              value={activeLayer.blendMode}
              aria-label="Karışım modu"
              onChange={(event) =>
                setLayerBlendMode(activeLayer.id, event.target.value as BlendMode)
              }
            >
              <option value="normal">Normal</option>
              <option value="multiply">Çarpma</option>
            </select>

            <div className={styles.opacityRow}>
              <div className={styles.opacityHeader}>
                <span className={styles.opacityLabel}>Opaklık</span>
                <span className={styles.opacityValue}>%{activeOpacityPercent}</span>
              </div>
              <input
                type="range"
                className={styles.opacitySlider}
                min={0}
                max={100}
                step={1}
                value={activeOpacityPercent}
                aria-label="Katman opaklığı"
                onChange={(event) =>
                  setLayerOpacity(activeLayer.id, Number(event.target.value) / 100)
                }
              />
            </div>

            <div className={styles.layerToggleRow} role="group" aria-label="Katman özellikleri">
              <button
                type="button"
                className={`${styles.layerModeButton} ${
                  activeLayer.alphaLock ? styles.selected : ''
                }`}
                aria-pressed={Boolean(activeLayer.alphaLock)}
                title="Alfa Kilidi (mevcut piksellerin saydamlığını koru)"
                onClick={() => toggleLayerAlphaLock(activeLayer.id)}
              >
                Alfa Kilidi
              </button>
              <button
                type="button"
                className={`${styles.layerModeButton} ${
                  activeLayer.clippingMask ? styles.selected : ''
                }`}
                disabled={!activeCanClip}
                aria-pressed={Boolean(activeLayer.clippingMask)}
                title="Altındaki katmana kırpma maskesi uygula"
                onClick={() => toggleLayerClippingMask(activeLayer.id)}
              >
                Kırpma
              </button>
              <button
                type="button"
                className={`${styles.layerModeButton} ${
                  isolatedLayerId === activeLayer.id ? styles.selected : ''
                }`}
                aria-pressed={isolatedLayerId === activeLayer.id}
                title="Katmanı tek başına ayrı sekmede düzenle (Alt+Önizleme Tık)"
                onClick={() => toggleIsolateLayer(activeLayer.id)}
              >
                İzole Et
              </button>
            </div>
          </div>
        )}

        <div
          className={`${styles.layerList} ${panelHeight ? styles.layerListExpanded : ''}`}
          role="list"
          aria-label="Katman listesi"
        >
          {displayLayers.map((layer, displayIdx) => {
            const storeIndex = layers.length - 1 - displayIdx
            const isSelected = layer.id === activeLayerId
            const isIsolated = layer.id === isolatedLayerId
            const isEditing = editingId === layer.id
            const isDropTarget = dropIndex === storeIndex && dragIndex !== storeIndex
            const thumbSrc = layerThumbnails[layer.id] || ''

            return (
              <div
                key={layer.id}
                role="listitem"
                draggable={!isEditing}
                className={[
                  styles.layerRow,
                  isSelected ? styles.selected : '',
                  layer.clippingMask ? styles.clippedRow : '',
                  isDropTarget ? styles.dropTarget : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActiveLayer(layer.id)}
                onDragStart={(event) => {
                  setDragIndex(storeIndex)
                  event.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  if (dropIndex !== storeIndex) setDropIndex(storeIndex)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  if (dragIndex !== null && dragIndex !== storeIndex) {
                    reorderLayer(dragIndex, storeIndex)
                  }
                  setDragIndex(null)
                  setDropIndex(null)
                }}
                onDragEnd={() => {
                  setDragIndex(null)
                  setDropIndex(null)
                }}
              >
                {layer.alphaLock && (
                  <span className={styles.alphaBadge} title="Alfa Kilidi açık" aria-label="Alfa Kilidi">
                    α
                  </span>
                )}

                <button
                  type="button"
                  className={styles.rowIconButton}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleLayerVisibility(layer.id)
                  }}
                  aria-label={layer.visible ? `${layer.name} gizle` : `${layer.name} göster`}
                  title={layer.visible ? 'Gizle' : 'Göster'}
                >
                  <EyeIcon visible={layer.visible} />
                </button>

                {layer.clippingMask && (
                  <span className={styles.clipArrow} title="Kırpma maskesi" aria-hidden="true">
                    ↳
                  </span>
                )}

                <div
                  className={`${styles.layerThumb} ${isIsolated ? styles.isolatedThumb : ''}`}
                  title="İzole etmek için Alt+Tık"
                  onClick={(event) => {
                    if (event.altKey) {
                      event.stopPropagation()
                      toggleIsolateLayer(layer.id)
                    }
                  }}
                >
                  {thumbSrc && (
                    <img
                      src={thumbSrc}
                      alt=""
                      className={styles.layerThumbImg}
                      draggable={false}
                    />
                  )}
                </div>

                {isEditing ? (
                  <input
                    type="text"
                    className={styles.renameInput}
                    value={draftName}
                    autoFocus
                    onFocus={(event) => event.currentTarget.select()}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setDraftName(event.target.value)}
                    onBlur={() => commitRename(layer.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        commitRename(layer.id)
                      } else if (event.key === 'Escape') {
                        setEditingId(null)
                      }
                    }}
                  />
                ) : (
                  <span
                    className={styles.layerName}
                    onDoubleClick={(event) => {
                      event.stopPropagation()
                      startRename(layer.id, layer.name)
                    }}
                    title="Adını değiştirmek için çift tıklayın"
                  >
                    {layer.name}
                  </span>
                )}

                {layer.alphaLock && (
                  <span className={styles.alphaBadge} title="Alfa Kilidi açık" aria-label="Alfa Kilidi">
                    α
                  </span>
                )}

                <button
                  type="button"
                  className={styles.rowIconButton}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleLayerLock(layer.id)
                  }}
                  aria-label={
                    layer.locked ? `${layer.name} kilidini aç` : `${layer.name} kilitle`
                  }
                  title={layer.locked ? 'Kilidi aç' : 'Kilitle'}
                >
                  <LockIcon locked={layer.locked} />
                </button>
              </div>
            )
          })}
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.footerButton}
            onClick={addLayer}
            aria-label="Yeni Katman"
            title="Yeni Katman (Ctrl+Shift+N)"
          >
            <PlusIcon />
          </button>

          <button
            type="button"
            className={styles.footerButton}
            onClick={onMergeDown}
            disabled={!canMergeDown}
            aria-label="Alttakiyle Birleştir"
            title="Alttakiyle Birleştir (Ctrl+M)"
          >
            <MergeDownIcon />
          </button>

          <button
            type="button"
            className={styles.footerButton}
            onClick={() => activeLayer && deleteLayer(activeLayer.id)}
            disabled={layers.length <= 1}
            aria-label="Katmanı Sil"
            title="Katmanı Sil"
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </FloatingPanel>
  )
}

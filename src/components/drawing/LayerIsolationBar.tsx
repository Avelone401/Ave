import { useDrawingStore, type IsolationBackdrop } from '@/state'
import styles from './LayerIsolationBar.module.css'

const BACKDROP_MODES: Array<{ id: IsolationBackdrop; label: string }> = [
  { id: 'checker', label: 'Dama' },
  { id: 'white', label: 'Beyaz' },
  { id: 'dark', label: 'Koyu' },
]

/** Affinity-style non-destructive layer isolation tab bar shown above the canvas workspace. */
export function LayerIsolationBar() {
  const isolatedLayerId = useDrawingStore((state) => state.isolatedLayerId)
  const isolationBackdrop = useDrawingStore((state) => state.isolationBackdrop)
  const documentName = useDrawingStore((state) => state.documentName)
  const layers = useDrawingStore((state) => state.layers)
  const exitLayerIsolation = useDrawingStore((state) => state.exitLayerIsolation)
  const setIsolationBackdrop = useDrawingStore((state) => state.setIsolationBackdrop)

  if (!isolatedLayerId) return null

  const isolatedLayer = layers.find((layer) => layer.id === isolatedLayerId)
  if (!isolatedLayer) return null

  return (
    <div className={styles.bar} role="region" aria-label="Katman izolasyon çubuğu">
      <div className={styles.tabs} role="tablist" aria-label="Çalışma görünümleri">
        <button
          type="button"
          role="tab"
          aria-selected={false}
          className={styles.docTab}
          onClick={exitLayerIsolation}
          title="Tüm katmanlı belge görünümüne geri dön"
        >
          <span>Belge: {documentName}</span>
        </button>

        <div role="tab" aria-selected={true} className={styles.activeTab}>
          <span className={styles.isoBadge} aria-hidden="true">
            İZOLE
          </span>
          <span className={styles.isoName}>{isolatedLayer.name}</span>
          <button
            type="button"
            className={styles.closeTabButton}
            onClick={exitLayerIsolation}
            aria-label="Katman izolasyonundan çık"
            title="İzolasyondan Çık"
          >
            ×
          </button>
        </div>
      </div>

      <div className={styles.backdropGroup} role="group" aria-label="İzolasyon arka planı">
        <span className={styles.backdropLabel}>Zemin</span>
        {BACKDROP_MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            className={`${styles.backdropButton} ${
              isolationBackdrop === mode.id ? styles.selected : ''
            }`}
            aria-pressed={isolationBackdrop === mode.id}
            onClick={() => setIsolationBackdrop(mode.id)}
          >
            {mode.label}
          </button>
        ))}
      </div>
    </div>
  )
}

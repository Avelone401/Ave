import { formatRecentDateTr, type RecentFile } from '@/domain'
import styles from './RecentFileCard.module.css'

type RecentFileCardProps = {
  file: RecentFile
  isSelected: boolean
  onSelect: () => void
  onOpen: () => void
  onRemove: () => void
}

export function RecentFileCard({
  file,
  isSelected,
  onSelect,
  onOpen,
  onRemove,
}: RecentFileCardProps) {
  const formattedDate = formatRecentDateTr(file.lastEditedIso)

  return (
    <div className={styles.cardWrap}>
      <button
        type="button"
        className={`${styles.card} ${isSelected ? styles.selected : ''}`}
        onClick={onSelect}
        onDoubleClick={onOpen}
        aria-label={`${file.filename}, ${file.width} × ${file.height}, ${formattedDate}`}
        aria-pressed={isSelected}
      >
        <div className={styles.thumbnail} aria-hidden="true">
          {file.thumbnailDataUrl && (
            <img src={file.thumbnailDataUrl} alt="" className={styles.thumbImg} />
          )}
        </div>
        <div className={styles.details}>
          <span className={styles.filename}>{file.filename}</span>
          <span className={styles.meta}>
            {file.width} × {file.height} · {file.dpi} DPI
          </span>
          {formattedDate && <span className={styles.meta}>{formattedDate}</span>}
        </div>
      </button>

      <button
        type="button"
        className={styles.removeBtn}
        aria-label={`${file.filename} öğesini listeden kaldır`}
        title="Listeden kaldır"
        onClick={(e) => {
          e.stopPropagation()
          onRemove()
        }}
      >
        ×
      </button>
    </div>
  )
}

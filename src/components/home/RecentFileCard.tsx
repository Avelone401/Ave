import type { RecentFile } from '@/domain'
import styles from './RecentFileCard.module.css'

type RecentFileCardProps = {
  file: RecentFile
  isSelected: boolean
  onSelect: () => void
  onOpen: () => void
}

export function RecentFileCard({
  file,
  isSelected,
  onSelect,
  onOpen,
}: RecentFileCardProps) {
  return (
    <button
      type="button"
      className={`${styles.card} ${isSelected ? styles.selected : ''}`}
      onClick={onSelect}
      onDoubleClick={onOpen}
      aria-label={`${file.filename}, ${file.width} by ${file.height}, ${file.lastEdited}`}
      aria-pressed={isSelected}
    >
      <div
        className={styles.thumbnail}
        style={{ backgroundColor: file.thumbnailColor }}
        aria-hidden="true"
      />
      <div className={styles.details}>
        <span className={styles.filename}>{file.filename}</span>
        <span className={styles.meta}>
          {file.width} × {file.height}
        </span>
        <span className={styles.meta}>{file.lastEdited}</span>
      </div>
    </button>
  )
}
